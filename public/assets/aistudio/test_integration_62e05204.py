"""Reproducible authorization and workflow checks against fresh isolated demo database.
Run: python tests/test_integration.py (from repository root).
All IDs/files are synthetic test fixtures. Never use real resident information.
"""
import os,sys,tempfile,io,base64
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
_TMP=tempfile.TemporaryDirectory(prefix='dg-security-test-')
os.environ['DRYGROUND_DB']=str(Path(_TMP.name)/'isolated.sqlite3')
os.environ['DRYGROUND_SEED_DEMO']='1'
from fastapi.testclient import TestClient
from app import app
from reportlab.pdfgen import canvas
from PIL import Image

def login(email,pwd):
    c=TestClient(app)
    r=c.post('/api/login',json={'email':email,'password':pwd})
    assert r.status_code==200,(email,r.status_code,r.text)
    c.headers.update({'X-CSRF-Token':r.json()['csrf']})
    return c,r.json()['user']

def check():
    admin,au=login('admin@dryground.demo','DemoAdmin!2026')
    manager,ma=login('sam@dryground.demo','DemoStaff!2026')
    resident,re=login('jordan@dryground.demo','DemoResident!2026')
    mira,mi=login('mira@dryground.demo','DemoResident!2026')
    other,ot=login('alex@dryground.demo','DemoResident!2026')
    finance,fi=login('finance@dryground.demo','DemoStaff!2026')
    assert admin.get('/health').json()['status']=='ok'
    assert manager.get('/api/residents').status_code==200
    assert other.get('/api/channels/2/messages').status_code==403
    assert resident.get('/api/channels/2/messages').status_code==200
    dm=resident.post('/api/channels/dm',json={'user_id':mi['id']})
    assert dm.status_code==200,dm.text
    cid=dm.json()['channel_id']
    assert mira.get(f'/api/channels/{cid}/messages').status_code==200
    assert other.get(f'/api/channels/{cid}/messages').status_code==403
    assert manager.get(f'/api/channels/{cid}/messages').status_code==403
    # Cross-house ride coordination is explicitly opt-in: a shared ride is visible to other houses.
    cross=resident.post('/api/rides',json={'origin':'Public library','destination':'Example group','depart_at':'2026-11-22T18:00','seats':2,'scope':'all','notes':'Test carpool'})
    assert cross.status_code==200,cross.text
    assert any(x['id']==cross.json()['id'] for x in other.get('/api/rides').json())
    assert other.post(f"/api/rides/{cross.json()['id']}/join").status_code==200
    assert resident.post(f'/api/channels/{cid}/messages',json={'body':'Hello, this message is private.'}).status_code==200
    assert len(mira.get(f'/api/channels/{cid}/messages').json())==1
    gr=resident.post('/api/requests',json={'kind':'grievance','body':'Confidential grievance for central review'})
    assert gr.status_code==200
    assert not any(x['id']==gr.json()['id'] for x in manager.get('/api/requests').json())
    assert any(x['id']==gr.json()['id'] for x in admin.get('/api/requests').json())
    intake=resident.post('/api/intake',json={'phone':'555-0102','emergency_contact':'Test Contact','employment_status':'seeking','id_available':'yes'})
    assert intake.status_code==200,intake.text
    assert resident.get('/api/intake').json()['stage']=='submitted'
    assert any(x['id']==intake.json()['id'] for x in manager.get('/api/intake').json())
    assert other.get('/api/intake').json() is None
    assert resident.post(f"/api/intake/{intake.json()['id']}/review",json={'stage':'approved','drug_test_status':'passed'}).status_code==403
    assert manager.post(f"/api/intake/{intake.json()['id']}/review",json={'stage':'approved','drug_test_status':'passed'}).status_code==200
    assert resident.get('/api/intake').json()['stage']=='approved'
    assert resident.post('/api/intake',json={'phone':'555-1234'}).status_code==409
    assert resident.post('/api/notices',json={'title':'Unapproved notice','body':'Not authorized','house_id':1}).status_code==403
    assert manager.post('/api/notices',json={'title':'Global notice not allowed','body':'Not authorized','house_id':None}).status_code==403
    # PDF version lifecycle and no access to drafts
    b=io.BytesIO();c=canvas.Canvas(b);c.drawString(50,720,'Synthetic demo agreement');c.save();pdf=b.getvalue()
    upload=admin.post('/api/documents',data={'title':'Test handbook','kind':'handbook','house_id':'1'},files={'upload':('demo.pdf',pdf,'application/pdf')})
    assert upload.status_code==200,upload.text
    did=upload.json()['id']
    assert resident.get(f'/api/documents/{did}/file').status_code==403
    assert admin.post(f'/api/documents/{did}/publish').status_code==200
    assert resident.get(f'/api/documents/{did}/file').status_code==200
    assert other.get(f'/api/documents/{did}/file').status_code==403
    # ID bytes are private and explicitly consented to in packet; PDF includes appendix.
    img=Image.new('RGB',(300,200),(200,225,203)); ib=io.BytesIO();img.save(ib,format='PNG');image=ib.getvalue()
    result=resident.post('/api/ids',files={'upload':('synthetic-id.png',image,'image/png')},data={'purpose':'identification'})
    assert result.status_code==200,result.text
    uid=result.json()['id']
    assert resident.get(f'/api/ids/{uid}/file').status_code==200
    assert other.get(f'/api/ids/{uid}/file').status_code==403
    sig='data:image/png;base64,'+base64.b64encode(image).decode()
    ack=resident.post(f'/api/documents/{did}/ack',json={'consent':True,'include_id':True,'signature_data':sig})
    assert ack.status_code==200,ack.text
    pkt=resident.get(f'/api/documents/{did}/signed-packet')
    assert pkt.status_code==200 and pkt.content[:4]==b'%PDF',pkt.text[:200] if pkt.status_code!=200 else ''
    from pypdf import PdfReader
    assert len(PdfReader(io.BytesIO(pkt.content)).pages)>=3
    assert other.get(f'/api/documents/{did}/signed-packet?user_id={re["id"]}').status_code==403
    assert len(admin.get(f'/api/documents/{did}/acknowledgements').json())==1
    # Meeting verified only by scoped manager, and finance-only confirm
    a=resident.post('/api/attendance',json={'fellowship':'AA','meeting':'Test only','happened_at':'2026-11-20T19:00','note':'self-reported'})
    assert a.status_code==200
    assert resident.post(f"/api/attendance/{a.json()['id']}/verify").status_code==403
    assert manager.post(f"/api/attendance/{a.json()['id']}/verify").status_code==200
    inv=resident.get('/api/invoices').json()[0]
    assert resident.post(f'/api/invoices/{inv["id"]}/confirm').status_code==403
    assert resident.post(f'/api/invoices/{inv["id"]}/report',json={'reference':'SYNTHETIC-REF-123'}).status_code==200
    assert finance.post(f'/api/invoices/{inv["id"]}/confirm').status_code==200
    assert resident.get('/api/invoices').json()[0]['status']=='confirmed'
    # API CSRF and unauthenticated access
    unsigned=TestClient(app)
    assert unsigned.get('/api/residents').status_code==401
    with TestClient(app) as no_csrf:
        rr=no_csrf.post('/api/login',json={'email':'jordan@dryground.demo','password':'DemoResident!2026'})
        assert rr.status_code==200
        assert no_csrf.post('/api/requests',json={'kind':'support','body':'No CSRF proof'}).status_code==403
    print('PASS: roles, tenant scope, DM privacy, grievance confidentiality, intake review, document publication, ID isolation, signed packet including opt-in ID, attendance, payments, CSRF')

if __name__=='__main__': check()
