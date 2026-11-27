"""Dry Ground Recovery local full-stack DEMO. All identities, payments and activity are synthetic.

The authoritative production deployment should replace SQLite/local files with Supabase/Postgres,
private object storage, security-reviewed policies and managed infrastructure.
"""
from __future__ import annotations
import base64,datetime,hashlib,io,json,mimetypes,os,pathlib,re,secrets,sqlite3,uuid
from collections import defaultdict
from typing import Optional
from fastapi import FastAPI, Request, Response, HTTPException, UploadFile, File, Form, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse,FileResponse,StreamingResponse,HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel,Field
from argon2.exceptions import VerifyMismatchError
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from db import connect,row,rows,run,init,NOW,ph
BASE=pathlib.Path(__file__).resolve().parent
PRIVATE=BASE/'private_uploads';PRIVATE.mkdir(parents=True,exist_ok=True)
app=FastAPI(title='Dry Ground Recovery Demo API',docs_url=None,redoc_url=None)
init(seed=os.getenv('DRYGROUND_SEED_DEMO','1')=='1')

class Payload(BaseModel):
    model_config={'extra':'forbid'}
class Login(Payload): email:str;password:str
class Message(Payload): body:str=Field(min_length=1,max_length=3000)
class DmStart(Payload): user_id:int
class Ride(Payload): origin:str=Field(min_length=2,max_length=180);destination:str=Field(min_length=2,max_length=180);depart_at:str;seats:int=Field(ge=1,le=6);scope:str='house';notes:str=Field(default='',max_length=800)
class Notice(Payload): title:str=Field(min_length=3,max_length=140);body:str=Field(min_length=3,max_length=5000);house_id:Optional[int]=None
class Attendance(Payload): fellowship:str;meeting:str=Field(min_length=2,max_length=180);happened_at:str;note:str=Field(default='',max_length=800)
class Chore(Payload): house_id:int;assignee_id:int;title:str=Field(min_length=3,max_length=180);due_at:str
class Checkin(Payload): kind:str;answers:dict
class StaffRequest(Payload): kind:str;body:str=Field(min_length=3,max_length=5000)
class Status(Payload): status:str
class Ack(Payload): consent:bool;signature_data:str;include_id:bool=False
class Payment(Payload): reference:str=Field(min_length=3,max_length=160)
class InvoiceCreate(Payload): user_id:int;amount_cents:int=Field(ge=1,le=1000000);label:str=Field(min_length=3,max_length=180);due_at:str
class ProfileUpdate(Payload): clean_date:Optional[str]=None
class IntakeCreate(Payload): phone:str=Field(default='',max_length=40); emergency_contact:str=Field(default='',max_length=170); employment_status:str=Field(default='unknown',max_length=60);id_available:str=Field(default='unknown',max_length=40)
class IntakeReview(Payload): stage:str;drug_test_status:Optional[str]=None
class HouseUpdate(Payload): manager_phone:Optional[str]=None;wifi_ssid:Optional[str]=None;wifi_secret:Optional[str]=None;quiet_hours:Optional[str]=None;story:Optional[str]=None
class ResidentCreate(Payload): name:str;email:str;password:str;house_id:int;role:str='resident'
class NotificationRead(Payload): notification_id:Optional[int]=None

SESSION_DAYS=4
UNSAFE={'POST','PUT','PATCH','DELETE'}
LOGIN_ATTEMPTS=defaultdict(list)
ALLOWED_MIME={'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png'}

def deny(message='Access denied',code=403):raise HTTPException(code,message)
def actor(request:Request):
    tok=request.cookies.get('dg_session','')
    if not tok:return None
    h=hashlib.sha256(tok.encode()).hexdigest()
    u=row('SELECT u.*, s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.status=?',(h,NOW(),'active'))
    return u

def user(request:Request):
    u=actor(request)
    if not u:deny('Please sign in',401)
    return u

def authrole(u,*roles):
    if u['role'] not in roles:deny()

def staff_house(u,hid):return u['role']=='admin' or (u['role']=='manager' and hid==u['house_id'])
def finance(u):return u['role'] in ('admin','finance')
def scoped(u,hid):return u['role']=='admin' or (hid and u['house_id']==hid)
def safe_user(u):return {k:u[k] for k in ('id','name','role','house_id','clean_date','status')}
def audit(uid,action,resource,rid=None):run('INSERT INTO audit_log(actor_id,action,resource,resource_id,at) VALUES(?,?,?,?,?)',(uid,action,resource,rid,NOW()))

def notify(uid,title,body,path=''):
    rid=run('INSERT INTO notifications(user_id,title,body,path,created_at) VALUES(?,?,?,?,?)',(uid,title,body,path,NOW()))
    return rid

def channel_access(u,ch):
    if not ch:return False
    if ch['kind']=='global':return True
    if ch['kind']=='house':return scoped(u,ch['house_id'])
    return bool(row('SELECT 1 FROM channel_members WHERE channel_id=? AND user_id=?',(ch['id'],u['id'])))

def peers_for_channel(ch):
    if ch['kind']=='global':return [r['id'] for r in rows("SELECT id FROM users WHERE status='active'")]
    if ch['kind']=='house':return [r['id'] for r in rows("SELECT id FROM users WHERE house_id=? OR role='admin'",(ch['house_id'],))]
    return [r['user_id'] for r in rows('SELECT user_id FROM channel_members WHERE channel_id=?',(ch['id'],))]

def file_bytes(upload:UploadFile, content:bytes):
    mime=upload.content_type
    if mime not in ALLOWED_MIME:deny('PDF, JPG or PNG only',400)
    if len(content)>8*1024*1024 or not content:deny('Files must be 1 byte–8 MB',400)
    if mime=='application/pdf' and not content.startswith(b'%PDF-'):deny('Invalid PDF',400)
    if mime=='image/png' and not content.startswith(b'\x89PNG\r\n\x1a\n'):deny('Invalid PNG',400)
    if mime=='image/jpeg' and not content.startswith(b'\xff\xd8\xff'):deny('Invalid JPEG',400)
    path=PRIVATE/(str(uuid.uuid4())+ALLOWED_MIME[mime]);path.write_bytes(content)
    return str(path)

class Hub:
    def __init__(self):self.clients=defaultdict(set)
    async def send(self,uid,payload):
        for ws in list(self.clients.get(uid,[])):
            try:await ws.send_json(payload)
            except Exception:self.clients[uid].discard(ws)
hub=Hub()

@app.middleware('http')
async def browser_security(request:Request, call_next):
    if request.url.path.startswith('/api/') and request.method in UNSAFE and request.url.path!='/api/login':
        u=actor(request)
        if not u:return JSONResponse({'detail':'Please sign in'},401)
        if request.headers.get('x-csrf-token')!=u['csrf']:
            return JSONResponse({'detail':'Missing or invalid CSRF token'},403)
    if request.method in UNSAFE:
        origin=request.headers.get('origin')
        host=request.headers.get('host','')
        if origin and not origin.endswith('://'+host):return JSONResponse({'detail':'Cross-site request blocked'},403)
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Referrer-Policy']='no-referrer'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Permissions-Policy']='geolocation=(self),camera=(self),microphone=()'
    response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'self'; object-src 'none'; frame-ancestors 'none'"
    response.headers['Cache-Control']='no-store' if request.url.path.startswith('/api/') else 'private, max-age=60'
    return response

@app.post('/api/login')
def login(req:Login, request:Request, response:Response):
    remote=request.client.host if request.client else 'local'
    attempts=[t for t in LOGIN_ATTEMPTS[remote] if (datetime.datetime.now(datetime.timezone.utc)-t).total_seconds()<600]
    LOGIN_ATTEMPTS[remote]=attempts
    if len(attempts)>=10:deny('Too many attempts; try later',429)
    u=row('SELECT * FROM users WHERE email=? AND status=?',(req.email.lower().strip(),'active'))
    valid=False
    if u:
        try:valid=ph.verify(u['password_hash'],req.password)
        except (VerifyMismatchError,Exception):pass
    if not valid:
        attempts.append(datetime.datetime.now(datetime.timezone.utc))
        deny('Invalid email or password',401)
    tok=secrets.token_urlsafe(48);csrf=secrets.token_urlsafe(32)
    expiry=(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(days=SESSION_DAYS)).isoformat()
    run('INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES(?,?,?,?)',(hashlib.sha256(tok.encode()).hexdigest(),u['id'],csrf,expiry))
    secure=request.url.scheme=='https' or request.headers.get('x-forwarded-proto','')=='https'
    response.set_cookie('dg_session',tok,httponly=True,secure=secure,samesite='strict',max_age=SESSION_DAYS*86400,path='/')
    audit(u['id'],'login','session')
    return {'user':safe_user(u),'csrf':csrf}

@app.post('/api/logout')
def logout(request:Request,response:Response):
    u=user(request);tok=request.cookies.get('dg_session','')
    run('DELETE FROM sessions WHERE token_hash=?',(hashlib.sha256(tok.encode()).hexdigest(),))
    response.delete_cookie('dg_session',path='/');audit(u['id'],'logout','session')
    return {'ok':True}

@app.get('/api/me')
def me(request:Request):
    u=user(request);return {'user':safe_user(u),'csrf':u['csrf']}

@app.get('/api/houses')
def houses(request:Request):
    u=user(request)
    return [{k:v for k,v in h.items() if k!='wifi_secret'} for h in rows('SELECT * FROM houses ORDER BY id')]

@app.get('/api/wifi')
def wifi(request:Request):
    u=user(request)
    if not u['house_id']:deny('House assignment required')
    h=row('SELECT wifi_ssid,wifi_secret FROM houses WHERE id=?',(u['house_id'],))
    return {'wifi_ssid':h['wifi_ssid'],'wifi_secret':h['wifi_secret'] if h['wifi_secret'] else 'Ask the house manager'}

@app.patch('/api/houses/{hid}')
def house_update(hid:int,p:HouseUpdate,request:Request):
    u=user(request)
    if not staff_house(u,hid):deny()
    changes=p.model_dump(exclude_none=True)
    if not changes:deny('No changes',400)
    for key,val in changes.items():
        if len(val)>3000:deny('Field too long',400)
        run(f'UPDATE houses SET {key}=? WHERE id=?',(val,hid))
    audit(u['id'],'update_house','house',hid)
    return {'ok':True}

@app.get('/api/directory')
def directory(request:Request):
    u=user(request)
    return rows("SELECT u.id,u.name,u.role,u.house_id,h.name AS house FROM users u LEFT JOIN houses h ON u.house_id=h.id WHERE u.status='active' ORDER BY u.name")

@app.get('/api/dashboard')
def dashboard(request:Request):
    u=user(request)
    if u['role']=='resident':
        uid=u['id']
        return {'meetings_pending':row('SELECT COUNT(*) n FROM attendance WHERE user_id=? AND status=?',(uid,'pending'))['n'],
                'meetings_verified':row('SELECT COUNT(*) n FROM attendance WHERE user_id=? AND status=?',(uid,'verified'))['n'],
                'open_chores':row('SELECT COUNT(*) n FROM chores WHERE assignee_id=? AND done_at IS NULL',(uid,))['n'],
                'rent_due_cents':row("SELECT COALESCE(SUM(amount_cents),0) n FROM invoices WHERE user_id=? AND status!='confirmed'",(uid,))['n'],
                'unread':row('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read_at IS NULL',(uid,))['n']}
    where='' if u['role'] in ('admin','finance') else ' WHERE house_id='+str(int(u['house_id'] or 0))
    return {'residents':row("SELECT COUNT(*) n FROM users WHERE role='resident' AND status='active'"+(' AND house_id='+str(int(u['house_id'])) if u['role']=='manager' else ''))['n'],
            'pending_meetings':row("SELECT COUNT(*) n FROM attendance a JOIN users u ON a.user_id=u.id WHERE a.status='pending'"+(' AND u.house_id='+str(int(u['house_id'])) if u['role']=='manager' else ''))['n'],
            'open_requests':row("SELECT COUNT(*) n FROM requests WHERE status='open'"+(' AND house_id='+str(int(u['house_id'])) if u['role']=='manager' else ''))['n'],
            'unpaid_invoices':row("SELECT COUNT(*) n FROM invoices WHERE status!='confirmed'"+(' AND house_id='+str(int(u['house_id'])) if u['role']=='manager' else ''))['n'],
            'unread':row('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read_at IS NULL',(u['id'],))['n']}

@app.get('/api/channels')
def channels(request:Request):
    u=user(request);all_channels=rows('SELECT * FROM channels ORDER BY kind DESC,id')
    allowed=[ch for ch in all_channels if channel_access(u,ch)]
    for ch in allowed:
        if ch['kind']=='dm':
            names=rows('SELECT u.name FROM channel_members cm JOIN users u ON cm.user_id=u.id WHERE cm.channel_id=? AND u.id!=?',(ch['id'],u['id']))
            ch['title']='DM · '+(', '.join(x['name'] for x in names) or 'Private message')
    return allowed

@app.post('/api/channels/dm')
def create_dm(p:DmStart,request:Request):
    u=user(request)
    v=row("SELECT id FROM users WHERE id=? AND status='active'",(p.user_id,))
    if not v or v['id']==u['id']:deny('Invalid recipient',400)
    # DMs cannot be discovered by a non-participant, even by ordinary staff.
    existing=row("""SELECT cm.channel_id AS id FROM channel_members cm
      JOIN channels ch ON cm.channel_id=ch.id
      WHERE ch.kind='dm' AND cm.user_id=? AND
      (SELECT COUNT(*) FROM channel_members m WHERE m.channel_id=ch.id)=2 AND
      EXISTS(SELECT 1 FROM channel_members m2 WHERE m2.channel_id=ch.id AND m2.user_id=?)""",(u['id'],v['id']))
    if existing:return {'channel_id':existing['id']}
    cid=run('INSERT INTO channels(kind,house_id,title,created_at) VALUES(?,?,?,?)',('dm',None,'Private conversation',NOW()))
    run('INSERT INTO channel_members(channel_id,user_id) VALUES(?,?)',(cid,u['id']))
    run('INSERT INTO channel_members(channel_id,user_id) VALUES(?,?)',(cid,v['id']))
    audit(u['id'],'open_dm','channel',cid)
    return {'channel_id':cid}

@app.get('/api/channels/{cid}/messages')
def get_messages(cid:int,request:Request):
    u=user(request);ch=row('SELECT * FROM channels WHERE id=?',(cid,))
    if not channel_access(u,ch):deny()
    return rows('SELECT m.id,m.channel_id,m.user_id,u.name AS sender,m.body,m.created_at FROM messages m JOIN users u ON u.id=m.user_id WHERE channel_id=? ORDER BY m.id DESC LIMIT 120',(cid,))[::-1]

@app.post('/api/channels/{cid}/messages')
async def post_message(cid:int,p:Message,request:Request):
    u=user(request);ch=row('SELECT * FROM channels WHERE id=?',(cid,))
    if not channel_access(u,ch):deny()
    message=p.body.strip()
    if not message:deny('Empty message',400)
    mid=run('INSERT INTO messages(channel_id,user_id,body,created_at) VALUES(?,?,?,?)',(cid,u['id'],message,NOW()))
    data={'id':mid,'channel_id':cid,'user_id':u['id'],'sender':u['name'],'body':message,'created_at':NOW()}
    for uid in peers_for_channel(ch):
        if uid!=u['id']:notify(uid,'New message',f'{u["name"]}: {message[:90]}','community')
        await hub.send(uid,{'event':'message','data':data})
    return data

@app.websocket('/ws')
async def websocket_messages(ws:WebSocket):
    origin=ws.headers.get('origin','')
    if origin and not origin.endswith('://'+ws.headers.get('host','')):
        await ws.close(code=1008);return
    tok=ws.cookies.get('dg_session','')
    lookup=row('''SELECT u.* FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND u.status='active' ''',(hashlib.sha256(tok.encode()).hexdigest(),NOW())) if tok else None
    if not lookup:await ws.close(code=1008);return
    uid=lookup['id'];await ws.accept();hub.clients[uid].add(ws)
    try:
        while True:await ws.receive_text()
    except WebSocketDisconnect:pass
    finally:hub.clients[uid].discard(ws)

@app.get('/api/notices')
def notices(request:Request):
    u=user(request)
    return rows('''SELECT n.*,u.name AS author FROM notices n JOIN users u ON n.author_id=u.id
       WHERE n.house_id IS NULL OR n.house_id=? ORDER BY n.id DESC LIMIT 100''',(u['house_id'],))
@app.post('/api/notices')
def post_notice(p:Notice,request:Request):
    u=user(request);authrole(u,'admin','manager')
    if p.house_id is None and u['role']!='admin':deny('Only administrators can post global notices')
    if p.house_id is not None and not staff_house(u,p.house_id):deny()
    rid=run('INSERT INTO notices(house_id,author_id,title,body,created_at) VALUES(?,?,?,?,?)',(p.house_id,u['id'],p.title,p.body,NOW()))
    target=rows("SELECT id FROM users WHERE status='active'"+(' AND house_id=?' if p.house_id is not None else ''),((p.house_id,) if p.house_id is not None else ()))
    for t in target:
        if t['id']!=u['id']:notify(t['id'],'House bulletin: '+p.title,p.body[:120],'community')
    audit(u['id'],'post_notice','notice',rid)
    return {'id':rid}

@app.get('/api/rides')
def get_rides(request:Request):
    u=user(request)
    rs=rows('''SELECT r.*,u.name AS requester,
     (SELECT COUNT(*) FROM ride_members rm WHERE rm.ride_id=r.id) AS joined
     FROM rides r JOIN users u ON u.id=r.requester_id
     WHERE r.house_id IS NULL OR r.house_id=? OR r.requester_id=? ORDER BY r.id DESC LIMIT 100''',(u['house_id'],u['id']))
    for r in rs:r['joined_by_me']=bool(row('SELECT 1 FROM ride_members WHERE ride_id=? AND user_id=?',(r['id'],u['id'])))
    return rs
@app.post('/api/rides')
def create_ride(p:Ride,request:Request):
    u=user(request)
    if len(p.depart_at)>40:deny('Invalid date',400)
    if p.scope not in ('house','all'):deny('Invalid visibility',400)
    # NULL house_id means visible to authenticated residents in all three houses.
    target_house=u['house_id'] if p.scope=='house' else None
    rid=run('INSERT INTO rides(requester_id,house_id,origin,destination,depart_at,seats,notes,created_at) VALUES(?,?,?,?,?,?,?,?)',(u['id'],target_house,p.origin,p.destination,p.depart_at,p.seats,p.notes,NOW()))
    audit(u['id'],'create_ride','ride',rid)
    return {'id':rid}
@app.post('/api/rides/{rid}/join')
def join_ride(rid:int,request:Request):
    u=user(request);r=row('SELECT * FROM rides WHERE id=?',(rid,))
    if not r or r['status']!='open' or (r['house_id'] and not scoped(u,r['house_id'])):deny()
    if r['requester_id']==u['id']:deny('You created this ride',400)
    if row('SELECT 1 FROM ride_members WHERE ride_id=? AND user_id=?',(rid,u['id'])):return {'ok':True}
    count=row('SELECT COUNT(*) n FROM ride_members WHERE ride_id=?',(rid,))['n']
    if count>=r['seats']:deny('Ride is full',409)
    run('INSERT INTO ride_members(ride_id,user_id) VALUES(?,?)',(rid,u['id']))
    notify(r['requester_id'],'Ride request joined',u['name']+' requested a seat','rides')
    return {'ok':True}

@app.get('/api/documents')
def documents(request:Request):
    u=user(request)
    if u['role'] in ('admin','manager'):
        q='SELECT d.*,u.name AS uploader FROM documents d JOIN users u ON u.id=d.uploaded_by WHERE 1=1'
        args=[]
        if u['role']=='manager':q+=' AND (d.house_id IS NULL OR d.house_id=?)';args.append(u['house_id'])
        return rows(q+' ORDER BY d.id DESC',tuple(args))
    return rows('''SELECT d.id,d.house_id,d.kind,d.title,d.version,d.status,d.filename,d.created_at,
      (SELECT signed_at FROM acknowledgements a WHERE a.document_id=d.id AND a.user_id=?) AS signed_at
      FROM documents d WHERE d.status='published' AND (d.house_id IS NULL OR d.house_id=?) ORDER BY d.id DESC''',(u['id'],u['house_id']))
@app.post('/api/documents')
async def doc_upload(request:Request,upload:UploadFile=File(...),title:str=Form(...),kind:str=Form('handbook'),house_id:str=Form('')):
    u=user(request);authrole(u,'admin','manager')
    hid=int(house_id) if house_id.strip() else None
    if u['role']=='manager' and (not hid or hid!=u['house_id']):deny('House managers may upload for their house only')
    if len(title)>180 or not title.strip():deny('Invalid title',400)
    if kind not in ('handbook','rules','intake','notice','other'):deny('Invalid category',400)
    content=await upload.read(8*1024*1024+1);fpath=file_bytes(upload,content)
    prior=row('SELECT COALESCE(MAX(version),0) n FROM documents WHERE kind=? AND house_id IS ?', (kind,hid))
    did=run('INSERT INTO documents(house_id,kind,title,version,status,file_path,filename,mime,uploaded_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',(hid,kind,title,prior['n']+1,'draft',fpath,pathlib.Path(upload.filename or 'upload').name[:180],upload.content_type,u['id'],NOW()))
    audit(u['id'],'upload_document','document',did)
    return {'id':did,'status':'draft'}
@app.post('/api/documents/{did}/publish')
def publish_doc(did:int,request:Request):
    u=user(request);authrole(u,'admin')
    d=row('SELECT * FROM documents WHERE id=?',(did,))
    if not d:deny('Not found',404)
    run("UPDATE documents SET status='archived' WHERE kind=? AND house_id IS ? AND status='published'",(d['kind'],d['house_id']))
    run("UPDATE documents SET status='published' WHERE id=?",(did,))
    audit(u['id'],'publish_document','document',did)
    return {'ok':True}

def permitted_doc(u,d):
    if not d:return False
    if u['role']=='admin':return True
    if u['role']=='manager' and (d['house_id'] is None or d['house_id']==u['house_id']):return True
    return d['status']=='published' and (d['house_id'] is None or d['house_id']==u['house_id'])
@app.get('/api/documents/{did}/file')
def download_doc(did:int,request:Request):
    u=user(request);d=row('SELECT * FROM documents WHERE id=?',(did,))
    if not permitted_doc(u,d):deny()
    return FileResponse(d['file_path'],media_type=d['mime'],filename=d['filename'],headers={'Cache-Control':'no-store'})

@app.post('/api/documents/{did}/ack')
def acknowledge(did:int,p:Ack,request:Request):
    u=user(request);d=row('SELECT * FROM documents WHERE id=?',(did,))
    if not permitted_doc(u,d) or d['status']!='published':deny()
    if not p.consent:deny('Consent is required',400)
    if not re.fullmatch(r'data:image/png;base64,[A-Za-z0-9+/=]+',p.signature_data) or len(p.signature_data)>220000:deny('Signature must be a PNG from the signature pad',400)
    raw=base64.b64decode(p.signature_data.split(',')[1],validate=True)
    if not raw.startswith(b'\x89PNG\r\n\x1a\n') or len(raw)>165000:deny('Invalid signature image',400)
    f=PRIVATE/(str(uuid.uuid4())+'.png');f.write_bytes(raw)
    if row('SELECT 1 FROM acknowledgements WHERE document_id=? AND user_id=?',(did,u['id'])):deny('Already acknowledged',409)
    aid=run('INSERT INTO acknowledgements(document_id,user_id,consent,include_id,signature_file,signed_at,ip_address) VALUES(?,?,?,?,?,?,?)',(did,u['id'],1,int(p.include_id),str(f),NOW(),request.client.host if request.client else 'unknown'))
    for dst in rows("SELECT id FROM users WHERE role='admin' AND status='active'"):
        notify(dst['id'],'New signed agreement',u['name']+' has signed '+d['title'],'staffdocs')
    audit(u['id'],'acknowledge_document','acknowledgement',aid)
    return {'id':aid,'signed_at':NOW(),'include_id':p.include_id}
@app.get('/api/documents/{did}/signed-packet')
def signed_packet(did:int,request:Request,user_id:Optional[int]=None):
    u=user(request);d=row('SELECT * FROM documents WHERE id=?',(did,))
    uid=user_id or u['id']
    owner=row('SELECT * FROM users WHERE id=?',(uid,))
    if not d or not owner:deny('Not found',404)
    if uid!=u['id'] and not (u['role']=='admin' or (u['role']=='manager' and owner['house_id']==u['house_id'])):deny()
    a=row('SELECT * FROM acknowledgements WHERE document_id=? AND user_id=?',(did,uid))
    if not a:deny('No signed acknowledgement',404)
    buf=io.BytesIO();c=canvas.Canvas(buf,pagesize=(612,792))
    c.setFont('Helvetica-Bold',17);c.drawString(55,720,'Dry Ground Recovery — Digital Acknowledgement')
    c.setFont('Helvetica',10)
    lines=[f'Resident: {owner["name"]}',f'Document: {d["title"]}',f'Version: {d["version"]}',f'Agreed: {a["signed_at"]} UTC',f'Consent to electronic signature: Yes',f'Document ID: {d["id"]}',f'Acknowledgement ID: {a["id"]}']
    for i,line in enumerate(lines):c.drawString(55,675-i*27,line)
    c.drawImage(a['signature_file'],55,420,width=240,height=100,preserveAspectRatio=True,mask='auto')
    c.drawString(55,396,'Electronic signature drawn by the signer in the demo application')
    c.setFont('Helvetica-Oblique',9);c.drawString(55,88,'Demo only: this packet is not a legal determination of enforceability.')
    c.save();buf.seek(0)
    pdf=PdfWriter()
    if d['mime']=='application/pdf':
        try:pdf.append(PdfReader(d['file_path']))
        except Exception:pass
    pdf.append(PdfReader(buf))
    if a.get('include_id'):
        latest=row("SELECT * FROM uploads WHERE user_id=? AND purpose='identification' ORDER BY id DESC LIMIT 1",(uid,))
        if latest and latest['mime']=='application/pdf':
            try:pdf.append(PdfReader(latest['file_path']))
            except Exception:pass
        elif latest and latest['mime'] in ('image/png','image/jpeg'):
            try:
                ib=io.BytesIO();ic=canvas.Canvas(ib,pagesize=(612,792))
                ic.setFont('Helvetica-Bold',16);ic.drawString(55,744,'Identification - consented private packet attachment')
                ic.setFont('Helvetica',9);ic.drawString(55,720,'Private: disclose only to appropriately authorized staff.')
                ic.drawImage(ImageReader(latest['file_path']),35,120,width=542,height=570,preserveAspectRatio=True,anchor='c',mask='auto')
                ic.showPage();ic.save();ib.seek(0);pdf.append(PdfReader(ib))
            except Exception:pass
    stream=io.BytesIO();pdf.write(stream);stream.seek(0)
    return StreamingResponse(stream,media_type='application/pdf',headers={'Content-Disposition':f'attachment; filename="signed-packet-{did}-{uid}.pdf"','Cache-Control':'no-store'})


@app.get('/api/documents/{did}/acknowledgements')
def document_signers(did:int,request:Request):
    u=user(request);authrole(u,'admin','manager')
    d=row('SELECT * FROM documents WHERE id=?',(did,))
    if not permitted_doc(u,d):deny()
    sql='SELECT a.id,a.document_id,a.user_id,a.signed_at,a.include_id,u.name,u.house_id FROM acknowledgements a JOIN users u ON u.id=a.user_id WHERE a.document_id=?'
    rs=rows(sql,(did,))
    return [x for x in rs if u['role']=='admin' or x['house_id']==u['house_id']]

@app.get('/api/intake')
def intake_get(request:Request):
    u=user(request)
    if u['role']=='admin':return rows('SELECT a.*,u.email FROM intake a JOIN users u ON a.user_id=u.id ORDER BY a.updated_at DESC')
    if u['role']=='manager':return rows('SELECT * FROM intake WHERE house_id=? ORDER BY updated_at DESC',(u['house_id'],))
    return row('SELECT * FROM intake WHERE user_id=?',(u['id'],))
@app.post('/api/intake')
def intake_submit(p:IntakeCreate,request:Request):
    u=user(request);authrole(u,'resident')
    prior=row('SELECT id,stage FROM intake WHERE user_id=?',(u['id'],))
    if prior and prior['stage']=='approved':deny('Approved intake cannot be altered without staff review',409)
    if prior:
        run('UPDATE intake SET phone=?,emergency_contact=?,employment_status=?,id_available=?,stage=?,updated_at=? WHERE id=?',(p.phone,p.emergency_contact,p.employment_status,p.id_available,'submitted',NOW(),prior['id']))
        iid=prior['id']
    else:
        iid=run('INSERT INTO intake(user_id,house_id,name,phone,emergency_contact,employment_status,id_available,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',(u['id'],u['house_id'],u['name'],p.phone,p.emergency_contact,p.employment_status,p.id_available,'submitted',NOW(),NOW()))
    for dst in rows("SELECT id FROM users WHERE role='admin' OR (role='manager' AND house_id=?)",(u['house_id'],)):
        notify(dst['id'],'New intake submitted','A resident completed an intake form.','intake')
    audit(u['id'],'submit_intake','intake',iid)
    return {'id':iid,'stage':'submitted'}
@app.post('/api/intake/{iid}/review')
def intake_review(iid:int,p:IntakeReview,request:Request):
    u=user(request);authrole(u,'admin','manager')
    r=row('SELECT * FROM intake WHERE id=?',(iid,))
    if not r or not staff_house(u,r['house_id']):deny()
    if p.stage not in ('under_review','approved','needs_information'):deny('Invalid review state',400)
    if p.drug_test_status and p.drug_test_status not in ('not_reviewed','passed','not_passed'):deny('Invalid test state',400)
    if p.stage=='approved' and p.drug_test_status!='passed':deny('An approved eligibility review is required before approval',400)
    run('UPDATE intake SET stage=?,drug_test_status=?,reviewed_by=?,updated_at=? WHERE id=?',(p.stage,p.drug_test_status or r['drug_test_status'],u['id'],NOW(),iid))
    notify(r['user_id'],'Intake updated','Your application stage: '+p.stage,'intake')
    audit(u['id'],'review_intake','intake',iid)
    return {'ok':True}

@app.post('/api/ids')
async def upload_id(request:Request,upload:UploadFile=File(...),purpose:str=Form('identification')):
    u=user(request)
    if purpose not in ('identification','attendance_proof','other'):deny('Invalid document purpose',400)
    data=await upload.read(8*1024*1024+1);fp=file_bytes(upload,data)
    i=run('INSERT INTO uploads(user_id,file_path,filename,mime,purpose,uploaded_at) VALUES(?,?,?,?,?,?)',(u['id'],fp,pathlib.Path(upload.filename or 'upload').name[:180],upload.content_type,purpose,NOW()))
    audit(u['id'],'upload_private_file','upload',i)
    return {'id':i,'purpose':purpose}
@app.get('/api/ids')
def list_ids(request:Request,user_id:Optional[int]=None):
    u=user(request);uid=user_id or u['id']
    owner=row('SELECT house_id FROM users WHERE id=?',(uid,))
    if not owner:deny('Not found',404)
    if uid!=u['id'] and not (u['role']=='admin' or (u['role']=='manager' and owner['house_id']==u['house_id'])):deny()
    return rows('SELECT id,filename,mime,purpose,uploaded_at,user_id FROM uploads WHERE user_id=? ORDER BY id DESC',(uid,))
@app.get('/api/ids/{iid}/file')
def download_id(iid:int,request:Request):
    u=user(request);f=row('SELECT uploads.*,users.house_id FROM uploads JOIN users ON users.id=uploads.user_id WHERE uploads.id=?',(iid,))
    if not f:deny('Not found',404)
    if f['user_id']!=u['id'] and not (u['role']=='admin' or (u['role']=='manager' and f['house_id']==u['house_id'])):deny()
    audit(u['id'],'view_private_upload','upload',iid)
    return FileResponse(f['file_path'],media_type=f['mime'],filename=f['filename'],headers={'Cache-Control':'no-store'})

@app.get('/api/attendance')
def list_attendance(request:Request):
    u=user(request)
    clause=' WHERE a.user_id=?';args=[u['id']]
    if u['role']=='admin':clause='';args=[]
    elif u['role']=='manager':clause=' WHERE u.house_id=?';args=[u['house_id']]
    return rows('''SELECT a.*,u.name AS resident,u.house_id FROM attendance a JOIN users u ON a.user_id=u.id'''+clause+' ORDER BY a.id DESC LIMIT 150',tuple(args))
@app.post('/api/attendance')
def attendance(p:Attendance,request:Request):
    u=user(request)
    if p.fellowship not in ('AA','NA','CA','Other'):deny('Invalid fellowship',400)
    rid=run('INSERT INTO attendance(user_id,fellowship,meeting,happened_at,note,created_at) VALUES(?,?,?,?,?,?)',(u['id'],p.fellowship,p.meeting,p.happened_at,p.note,NOW()))
    audit(u['id'],'log_meeting','attendance',rid)
    return {'id':rid,'status':'pending'}
@app.post('/api/attendance/{aid}/verify')
def verify_attendance(aid:int,request:Request):
    u=user(request);authrole(u,'manager','admin')
    a=row('SELECT a.*,u.house_id FROM attendance a JOIN users u ON a.user_id=u.id WHERE a.id=?',(aid,))
    if not a or not staff_house(u,a['house_id']):deny()
    run('UPDATE attendance SET status=?,approved_by=?,approved_at=? WHERE id=?',('verified',u['id'],NOW(),aid))
    notify(a['user_id'],'Meeting verified','A staff member verified a meeting entry.','meetings')
    audit(u['id'],'verify_meeting','attendance',aid)
    return {'ok':True}

@app.get('/api/chores')
def chores(request:Request):
    u=user(request)
    if u['role']=='admin':return rows('SELECT c.*,u.name AS assignee FROM chores c JOIN users u ON c.assignee_id=u.id ORDER BY c.id DESC LIMIT 150')
    if u['role']=='manager':return rows('SELECT c.*,u.name AS assignee FROM chores c JOIN users u ON c.assignee_id=u.id WHERE c.house_id=? ORDER BY c.id DESC',(u['house_id'],))
    return rows('SELECT * FROM chores WHERE assignee_id=? ORDER BY id DESC',(u['id'],))
@app.post('/api/chores')
def create_chore(p:Chore,request:Request):
    u=user(request);authrole(u,'manager','admin')
    if not staff_house(u,p.house_id):deny()
    if not row('SELECT id FROM users WHERE id=? AND house_id=?',(p.assignee_id,p.house_id)):deny('Assignee not assigned to that house',400)
    rid=run('INSERT INTO chores(house_id,assignee_id,title,due_at,created_by,created_at) VALUES(?,?,?,?,?,?)',(p.house_id,p.assignee_id,p.title,p.due_at,u['id'],NOW()))
    notify(p.assignee_id,'New house task',p.title,'tasks')
    audit(u['id'],'assign_chore','chore',rid)
    return {'id':rid}
@app.post('/api/chores/{cid}/complete')
def chore_complete(cid:int,request:Request):
    u=user(request);c=row('SELECT * FROM chores WHERE id=?',(cid,))
    if not c or (c['assignee_id']!=u['id'] and not staff_house(u,c['house_id'])):deny()
    run('UPDATE chores SET done_at=COALESCE(done_at,?) WHERE id=?',(NOW(),cid))
    audit(u['id'],'complete_chore','chore',cid)
    return {'ok':True}

@app.get('/api/checkins')
def checkins(request:Request):
    u=user(request)
    # Reflections are private to the resident, including from ordinary house managers.
    return rows('SELECT * FROM checkins WHERE user_id=? ORDER BY id DESC LIMIT 30',(u['id'],))
@app.post('/api/checkins')
def create_checkin(p:Checkin,request:Request):
    u=user(request)
    if p.kind not in ('daily','weekly'):deny('Invalid check-in',400)
    if len(json.dumps(p.answers))>9000:deny('Answers too long',400)
    rid=run('INSERT INTO checkins(user_id,kind,answers,created_at) VALUES(?,?,?,?)',(u['id'],p.kind,json.dumps(p.answers),NOW()))
    audit(u['id'],'submit_private_checkin','checkin',rid)
    return {'id':rid}

@app.get('/api/requests')
def requests_list(request:Request):
    u=user(request)
    if u['role']=='resident':sql='SELECT * FROM requests WHERE user_id=?';args=(u['id'],)
    elif u['role']=='admin':sql='SELECT * FROM requests';args=()
    elif u['role']=='manager':sql="SELECT * FROM requests WHERE house_id=? AND kind!='grievance'";args=(u['house_id'],)
    else:return []
    return rows(sql+' ORDER BY id DESC LIMIT 150',args)
@app.post('/api/requests')
def create_request(p:StaffRequest,request:Request):
    u=user(request)
    if p.kind not in ('grievance','maintenance','pass','support','feedback'):deny('Invalid request category',400)
    rid=run('INSERT INTO requests(user_id,house_id,kind,body,created_at) VALUES(?,?,?,?,?)',(u['id'],u['house_id'],p.kind,p.body,NOW()))
    recipients=rows("SELECT id FROM users WHERE role='admin' AND status='active'") if p.kind=='grievance' else rows("SELECT id FROM users WHERE (role='admin' OR (role='manager' AND house_id=?)) AND status='active'",(u['house_id'],))
    for r in recipients:notify(r['id'],'New '+p.kind,'A new resident request requires review.','requests')
    audit(u['id'],'create_request','request',rid)
    return {'id':rid,'status':'open'}
@app.patch('/api/requests/{rid}')
def update_request(rid:int,p:Status,request:Request):
    u=user(request);r=row('SELECT * FROM requests WHERE id=?',(rid,))
    if not r:deny('Not found',404)
    if r['kind']=='grievance' and u['role']!='admin':deny()
    elif not staff_house(u,r['house_id']):deny()
    if p.status not in ('open','reviewing','resolved'):deny('Invalid status',400)
    run('UPDATE requests SET status=? WHERE id=?',(p.status,rid))
    notify(r['user_id'],'Request updated','Your '+r['kind']+' request is now '+p.status+'.','requests')
    audit(u['id'],'update_request','request',rid)
    return {'ok':True}

@app.get('/api/invoices')
def invoices(request:Request):
    u=user(request)
    if finance(u):return rows('SELECT i.*,u.name AS resident FROM invoices i JOIN users u ON i.user_id=u.id ORDER BY i.id DESC LIMIT 200')
    return rows('SELECT * FROM invoices WHERE user_id=? ORDER BY id DESC',(u['id'],))
@app.post('/api/invoices')
def invoice_create(p:InvoiceCreate,request:Request):
    u=user(request)
    if not finance(u):deny()
    res=row("SELECT id,house_id FROM users WHERE id=? AND role='resident'",(p.user_id,))
    if not res:deny('Resident not found',404)
    rid=run('INSERT INTO invoices(user_id,house_id,label,amount_cents,due_at,created_at) VALUES(?,?,?,?,?,?)',(p.user_id,res['house_id'],p.label,p.amount_cents,p.due_at,NOW()))
    notify(p.user_id,'Housing fee invoice',p.label,'rent')
    audit(u['id'],'create_invoice','invoice',rid)
    return {'id':rid}
@app.post('/api/invoices/{iid}/report')
def report_payment(iid:int,p:Payment,request:Request):
    u=user(request);i=row('SELECT * FROM invoices WHERE id=?',(iid,))
    if not i or i['user_id']!=u['id']:deny()
    if i['status']=='confirmed':deny('Already confirmed',409)
    run('UPDATE invoices SET reported_reference=?,status=? WHERE id=?',(p.reference,'reported',iid))
    for r in rows("SELECT id FROM users WHERE role IN ('admin','finance')"):notify(r['id'],'Payment awaiting reconciliation','A resident submitted a payment reference.','rent')
    audit(u['id'],'report_payment','invoice',iid)
    return {'ok':True,'status':'reported'}
@app.post('/api/invoices/{iid}/confirm')
def confirm_payment(iid:int,request:Request):
    u=user(request)
    if not finance(u):deny()
    i=row('SELECT * FROM invoices WHERE id=?',(iid,))
    if not i or i['status']!='reported':deny('Only reported payments can be confirmed',409)
    run('UPDATE invoices SET status=?,reconciled_by=? WHERE id=?',('confirmed',u['id'],iid))
    notify(i['user_id'],'Payment confirmed','Finance has reconciled your reported payment.','rent')
    audit(u['id'],'confirm_payment','invoice',iid)
    return {'ok':True}

@app.get('/api/residents')
def resident_roster(request:Request):
    u=user(request);authrole(u,'admin','manager','finance')
    base="SELECT u.id,u.name,u.email,u.role,u.house_id,h.name AS house,u.status,u.clean_date,u.created_at FROM users u LEFT JOIN houses h ON u.house_id=h.id WHERE u.role='resident'"
    return rows(base+(' AND u.house_id=?' if u['role']=='manager' else '')+' ORDER BY u.name',(u['house_id'],) if u['role']=='manager' else ())
@app.post('/api/residents')
def add_resident(p:ResidentCreate,request:Request):
    u=user(request);authrole(u,'admin')
    if p.role not in ('resident','manager'):deny('Unsupported role',400)
    if len(p.password)<12:deny('Password too short',400)
    if not row('SELECT id FROM houses WHERE id=?',(p.house_id,)):deny('House not found',400)
    try:r=run('INSERT INTO users(email,password_hash,name,role,house_id,status,created_at) VALUES(?,?,?,?,?,?,?)',(p.email.strip().lower(),ph.hash(p.password),p.name,p.role,p.house_id,'active',NOW()))
    except sqlite3.IntegrityError:deny('Email already exists',409)
    audit(u['id'],'create_resident','user',r)
    return {'id':r}
@app.patch('/api/profile')
def update_profile(p:ProfileUpdate,request:Request):
    u=user(request)
    if p.clean_date:
        try:datetime.date.fromisoformat(p.clean_date)
        except ValueError:deny('Invalid date',400)
        run('UPDATE users SET clean_date=? WHERE id=?',(p.clean_date,u['id']))
    return {'ok':True}

@app.get('/api/notifications')
def notifications(request:Request):
    u=user(request)
    return rows('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60',(u['id'],))
@app.post('/api/notifications/read')
def read_notification(p:NotificationRead,request:Request):
    u=user(request)
    if p.notification_id:run('UPDATE notifications SET read_at=? WHERE id=? AND user_id=?',(NOW(),p.notification_id,u['id']))
    else:run('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL',(NOW(),u['id']))
    return {'ok':True}

@app.get('/api/reports')
def reports(request:Request):
    u=user(request);authrole(u,'admin','manager','finance')
    house=' AND u.house_id=?' if u['role']=='manager' else ''
    args=(u['house_id'],) if u['role']=='manager' else ()
    attendance=rows('''SELECT u.house_id,h.name AS house,COUNT(*) total,
          SUM(CASE WHEN a.status='verified' THEN 1 ELSE 0 END) verified
          FROM attendance a JOIN users u ON a.user_id=u.id LEFT JOIN houses h ON u.house_id=h.id
          WHERE 1=1'''+house+' GROUP BY u.house_id,h.name',args)
    financial=rows('''SELECT h.name AS house,COUNT(*) invoices,
        SUM(CASE WHEN i.status='confirmed' THEN i.amount_cents ELSE 0 END) confirmed_cents,
        SUM(CASE WHEN i.status!='confirmed' THEN i.amount_cents ELSE 0 END) outstanding_cents
        FROM invoices i JOIN houses h ON i.house_id=h.id JOIN users u ON i.user_id=u.id
        WHERE 1=1'''+house+' GROUP BY h.name',args) if finance(u) else []
    grievance_count=row("SELECT COUNT(*) n FROM requests WHERE kind='grievance' AND status!='resolved'")['n'] if u['role']=='admin' else None
    return {'attendance':attendance,'financial':financial,'grievances_open':grievance_count,'generated_at':NOW()}
@app.get('/api/audit')
def audit_list(request:Request):
    u=user(request);authrole(u,'admin')
    return rows('''SELECT a.*,u.name AS actor FROM audit_log a LEFT JOIN users u ON a.actor_id=u.id ORDER BY a.id DESC LIMIT 150''')

@app.get('/health')
def health():return {'status':'ok','mode':'local-demo','data':'persistent-sqlite'}
@app.get('/manifest.webmanifest')
def manifest():return FileResponse(BASE/'static'/'manifest.webmanifest',media_type='application/manifest+json')
@app.get('/service-worker.js')
def service_worker():return FileResponse(BASE/'static'/'service-worker.js',media_type='application/javascript')
app.mount('/assets',StaticFiles(directory=BASE/'static'),name='assets')
@app.get('/')
def index():return FileResponse(BASE/'static'/'index.html')
@app.get('/{rest:path}')
def spa(rest:str):
    # SPA fallback for non-API routes; API 404 stays 404.
    if rest.startswith(('api/','private_uploads/','data/')):deny('Not found',404)
    return FileResponse(BASE/'static'/'index.html')
