"""SQLite persistence for the LOCAL demo; use Supabase Postgres in hosted production."""
from __future__ import annotations
import sqlite3, os, pathlib, json, datetime, secrets
from argon2 import PasswordHasher
DBPATH = pathlib.Path(os.getenv('DRYGROUND_DB', str(pathlib.Path(__file__).parent/'data'/'dryground.sqlite3')))
ph=PasswordHasher(time_cost=2,memory_cost=16384,parallelism=2)
NOW=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')

def connect():
    DBPATH.parent.mkdir(parents=True,exist_ok=True)
    c=sqlite3.connect(DBPATH, timeout=20,check_same_thread=False)
    c.row_factory=sqlite3.Row
    c.execute('PRAGMA foreign_keys=ON')
    c.execute('PRAGMA journal_mode=WAL')
    return c

def rows(sql,args=()):
    with connect() as c: return [dict(x) for x in c.execute(sql,args).fetchall()]
def row(sql,args=()):
    with connect() as c:
        v=c.execute(sql,args).fetchone();return dict(v) if v else None
def run(sql,args=()):
    with connect() as c:
        r=c.execute(sql,args)
        c.commit();return r.lastrowid

def init(seed=False):
    with connect() as c:
        c.executescript('''
CREATE TABLE IF NOT EXISTS houses (id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL, manager_phone TEXT DEFAULT '', wifi_ssid TEXT DEFAULT '', wifi_secret TEXT DEFAULT '', quiet_hours TEXT DEFAULT '', story TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','manager','finance','resident')), house_id INTEGER REFERENCES houses(id), status TEXT NOT NULL DEFAULT 'active', clean_date TEXT DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), csrf TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS channels (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('global','house','dm')), house_id INTEGER REFERENCES houses(id), title TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS channel_members (channel_id INTEGER NOT NULL REFERENCES channels(id), user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY(channel_id,user_id));
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id), user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notices (id INTEGER PRIMARY KEY, house_id INTEGER REFERENCES houses(id), author_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rides (id INTEGER PRIMARY KEY, requester_id INTEGER NOT NULL REFERENCES users(id), house_id INTEGER REFERENCES houses(id), origin TEXT NOT NULL, destination TEXT NOT NULL, depart_at TEXT NOT NULL, seats INTEGER NOT NULL, notes TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ride_members (ride_id INTEGER REFERENCES rides(id), user_id INTEGER REFERENCES users(id), PRIMARY KEY(ride_id,user_id));
CREATE TABLE IF NOT EXISTS documents (id INTEGER PRIMARY KEY, house_id INTEGER REFERENCES houses(id), kind TEXT NOT NULL, title TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'draft', file_path TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, uploaded_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS acknowledgements (id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id), user_id INTEGER NOT NULL REFERENCES users(id), consent INTEGER NOT NULL, include_id INTEGER NOT NULL DEFAULT 0, signature_file TEXT NOT NULL, signed_at TEXT NOT NULL, ip_address TEXT NOT NULL, UNIQUE(document_id,user_id));
CREATE TABLE IF NOT EXISTS uploads (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), file_path TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, purpose TEXT NOT NULL, uploaded_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS attendance (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), fellowship TEXT NOT NULL, meeting TEXT NOT NULL, happened_at TEXT NOT NULL, note TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', approved_by INTEGER REFERENCES users(id), approved_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chores (id INTEGER PRIMARY KEY, house_id INTEGER NOT NULL REFERENCES houses(id), assignee_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, due_at TEXT NOT NULL, done_at TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS checkins (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL, answers TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), house_id INTEGER REFERENCES houses(id), kind TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', assigned_to INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invoices (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), house_id INTEGER REFERENCES houses(id), label TEXT NOT NULL, amount_cents INTEGER NOT NULL, due_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'unpaid', reported_reference TEXT DEFAULT '', reconciled_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL, path TEXT DEFAULT '', read_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS intake (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id), house_id INTEGER REFERENCES houses(id), name TEXT NOT NULL, phone TEXT DEFAULT '', emergency_contact TEXT DEFAULT '', employment_status TEXT DEFAULT 'unknown', id_available TEXT DEFAULT 'unknown', drug_test_status TEXT DEFAULT 'not_reviewed', stage TEXT DEFAULT 'draft', reviewed_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY, actor_id INTEGER REFERENCES users(id), action TEXT NOT NULL, resource TEXT NOT NULL, resource_id INTEGER, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id,id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id,read_at);
CREATE INDEX IF NOT EXISTS idx_docs_house ON documents(house_id,status);
CREATE INDEX IF NOT EXISTS idx_requests_house ON requests(house_id,kind,status);
''')
    with connect() as c:
        cols=[r[1] for r in c.execute('PRAGMA table_info(acknowledgements)')]
        if 'include_id' not in cols:c.execute('ALTER TABLE acknowledgements ADD COLUMN include_id INTEGER NOT NULL DEFAULT 0')
    if seed and not row('SELECT id FROM users LIMIT 1'):seed_demo()

def seed_demo():
    names=[('Creekside','3913 Creekside Drive, Nashville, TN 37211, USA'),('Whitaker','5169 Whitaker Drive, Nashville, TN 37211, USA'),('Benzing','83 Benzing Road, Nashville, TN 37013, USA')]
    with connect() as c:
        for name,address in names:
            c.execute('INSERT INTO houses(name,address,manager_phone,wifi_ssid,quiet_hours,story) VALUES(?,?,?,?,?,?)', (name,address,'Contact house manager','Contact staff for Wi-Fi details','See approved house handbook',name+' recovery residence — sample demonstration information'))
        for kind,hid,title in [('global',None,'All-house community'),('house',1,'Creekside house'),('house',2,'Whitaker house'),('house',3,'Benzing house')]:
            c.execute('INSERT INTO channels(kind,house_id,title,created_at) VALUES(?,?,?,?)',(kind,hid,title,NOW()))
        users=[('admin@dryground.demo','Demo Admin','admin',None),('sam@dryground.demo','Sam Manager','manager',1),('jordan@dryground.demo','Jordan Reed','resident',1),('mira@dryground.demo','Mira Cole','resident',1),('alex@dryground.demo','Alex Bailey','resident',2),('taylor@dryground.demo','Taylor Quinn','resident',3),('finance@dryground.demo','Finance Team','finance',None)]
        for email,name,role,hid in users:
            pwd='DemoAdmin!2026' if role=='admin' else 'DemoResident!2026' if role=='resident' else 'DemoStaff!2026'
            c.execute('INSERT INTO users(email,password_hash,name,role,house_id,status,clean_date,created_at) VALUES(?,?,?,?,?,?,?,?)',(email,ph.hash(pwd),name,role,hid,'active','2026-10-20' if role=='resident' else '',NOW()))
        c.execute("INSERT INTO notices(house_id,author_id,title,body,created_at) VALUES(NULL,1,?,?,?)",('Welcome to Dry Ground','Connect with your house, log meetings, check in and share ride requests. This is synthetic sample data.',NOW()))
        c.execute("INSERT INTO notices(house_id,author_id,title,body,created_at) VALUES(1,2,?,?,?)",('House meeting','Weekly house meeting: see staff for approved schedule.',NOW()))
        c.execute('INSERT INTO messages(channel_id,user_id,body,created_at) VALUES(1,3,?,?)',('Glad to be here. Anyone attending a meeting this evening?',NOW()))
        c.execute('INSERT INTO messages(channel_id,user_id,body,created_at) VALUES(2,4,?,?)',('Reminder: shared kitchen clean-up is tonight.',NOW()))
        c.execute('INSERT INTO rides(requester_id,house_id,origin,destination,depart_at,seats,notes,created_at) VALUES(3,1,?,?,?,?,?,?)',('Creekside','Last Stop Club','2026-11-22T18:15:00',2,'Looking to share a ride; split fare voluntarily.',NOW()))
        c.execute('INSERT INTO chores(house_id,assignee_id,title,due_at,created_by,created_at) VALUES(1,3,?,?,2,?)',('Kitchen clean-up','2026-11-23T19:00:00',NOW()))
        c.execute('INSERT INTO attendance(user_id,fellowship,meeting,happened_at,note,created_at) VALUES(3,?,?,?, ?,?)',('AA','Example Nashville meeting','2026-11-20T19:00:00','Awaiting chairperson signature or staff review',NOW()))
        c.execute('INSERT INTO invoices(user_id,house_id,label,amount_cents,due_at,created_at) VALUES(3,1,?,?,?,?)',('Weekly housing fee — demonstration',22500,'2026-11-27T20:00:00',NOW()))
        c.execute('INSERT INTO invoices(user_id,house_id,label,amount_cents,due_at,created_at) VALUES(4,1,?,?,?,?)',('Weekly housing fee — demonstration',22500,'2026-11-27T20:00:00',NOW()))
        c.commit()
