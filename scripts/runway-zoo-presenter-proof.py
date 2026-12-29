import os, json, time, math, base64, hashlib, pathlib, subprocess, urllib.request, urllib.error, uuid, sys
from PIL import Image
from io import BytesIO
ROOT=pathlib.Path("/tmp/miss-pitch-private")
ROOT.mkdir(exist_ok=True)
KEY=os.environ["RUNWAYML_API_SECRET"].strip()
assert KEY
API="https://api.dev.runwayml.com"
TAG="campaign:hen-bea-zoo-proof"
REFERENCE="https://henandbeas-musichouse.netlify.app/music-stories/assets/rooms/zoo-10.webp"
REFHASH="9510d91e8ec31a67e0ac5fb70bbc1a2f7f61e34d8d1b5ba50c6c184131809a0e"
NAME="Miss Pitch - Hen and Bea"
SCRIPT="Hello, I'm Miss Pitch. Want to help your child discover music without a piano? Try our free Music House keyboard and listening games. Then join Hen and Bea on a Musical Trip to the Zoo, exploring loud, quiet, fast and slow. Download the interactive story for five pounds, and the matching activity pack for one ninety-nine."
receipt={"name":NAME,"script":SCRIPT,"reference":REFERENCE,"reference_sha256":REFHASH,"crop":[700,0,1078,590],"private":True}
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):
  return None
opener=urllib.request.build_opener(NoRedirect())
def req(path, payload=None, method=None):
 method=method or ("GET" if payload is None else "POST")
 headers={"Authorization":"Bearer "+KEY,"X-Runway-Version":"2024-11-06","Accept":"application/json"}
 if payload is not None:
  headers.update({"Content-Type":"application/json","X-Runway-Tags":TAG})
 try:
  with opener.open(urllib.request.Request(API+path,data=None if payload is None else json.dumps(payload).encode(),headers=headers,method=method),timeout=60) as r:
   return json.loads(r.read(12_000_000))
 except urllib.error.HTTPError as e:
  error={"path":path,"status":e.code}
  try:
   j=json.loads(e.read(800000))
   # Keep full errors privately only; never expose input or URL in logs.
   error["detail"]=j
  except Exception: pass
  receipt["error"]=error
  raise RuntimeError(f"{method} {path.split('/')[1]}/{path.split('/')[2]} HTTP {e.code}") from None
def balance():
 return req("/v1/organization").get("creditBalance")
def encrypt():
 pub=ROOT/"public.pem"
 pub.write_text("""-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAmRbdPu8jCFXIr6lPsEzT
MnNJQad21/kYmkDf9B95zwh/oVl/TqmESTokkG3KGilAUjKBOk0nwJAolaUsTWfo
wof7kPJ81E7ybslCvotKyiFY9YZjhuSpShsiOamBSlVbU8Oj10p4xsT5PdtpmRWN
097mp4TGkdoSZnOqL+cFH+UmHap3o5JS6QJeaaPMPKWK9Ph+NKW5DPKBbS87ehxo
EaipbE5EcKao012cEPtt28fefWuec3c4KI5k9t1fewHA0NjamtR1WNOE0HKUevPy
wI7iUksYlpNG97SOyODxU1OwoV32hr0WyrlILqT2AWsA/dCMeq3v/xyFRQ9PGMp1
9wIDAQAB
-----END PUBLIC KEY-----
""")
 secret=ROOT/"secret"; secret.write_text(os.urandom(32).hex());os.chmod(secret,0o600)
 out=ROOT/"encrypted";out.mkdir(exist_ok=True)
 receipt_file=ROOT/"receipt.json";receipt_file.write_text(json.dumps(receipt,indent=2))
 for f in [receipt_file,ROOT/"presenter.mp4"]:
  if f.exists():
   subprocess.run(["openssl","enc","-aes-256-cbc","-pbkdf2","-iter","200000","-salt","-in",str(f),"-out",str(out/(f.name+".enc")),"-pass","file:"+str(secret)],check=True)
 subprocess.run(["openssl","pkeyutl","-encrypt","-pubin","-inkey",str(pub),"-pkeyopt","rsa_padding_mode:oaep","-pkeyopt","rsa_oaep_md:sha256","-in",str(secret),"-out",str(out/"secret.enc")],check=True)
 secret.unlink()
try:
 before=balance();receipt["balance_before"]=before;print("API balance before:",before,flush=True)
 source=urllib.request.urlopen(REFERENCE,timeout=30).read();assert hashlib.sha256(source).hexdigest()==REFHASH,"Public source image changed"
 image=Image.open(BytesIO(source)).convert("RGB").crop((700,0,1078,590))
 image=image.resize((756,1180),Image.Resampling.LANCZOS)
 buf=BytesIO();image.save(buf,format="PNG");data=buf.getvalue()
 assert len(data)<3_800_000
 # Prevent duplicate avatar creation or accidental generation from stale state.
 existing=req("/v1/avatars?limit=100")
 found=[a for a in existing.get("data",[]) if a.get("name")==NAME]
 assert len(found)==1,"Expected exactly the existing unsuccessful avatar"
 aid=found[0]["id"];uuid.UUID(aid);receipt["avatar_id"]=aid
 previous=req("/v1/avatars/"+aid)
 assert previous.get("status")=="FAILED","Existing avatar was not failed; do not change it"
 assert "text cannot be used" in previous.get("failureReason","").lower(),"Unexpected failure; stop for manual review"
 avatar=req("/v1/avatars/"+aid,{"personality":"You are Miss Pitch, an adult brand presenter. Introduce digital music learning resources to parents and carers with a warm, professional tone.","startScript":"Hello, I am Miss Pitch. Welcome to the Music House."},method="PATCH")
 print("Revised adult-facing avatar profile accepted",flush=True)
 for i in range(90):
  avatar=req("/v1/avatars/"+aid)
  st=str(avatar.get("status","")).upper()
  if st in ("READY","AVATARREADY","SUCCEEDED","ACTIVE"):
   break
  if "FAIL" in st or "ERROR" in st:
   receipt["avatar_failure_reason"]=avatar.get("failureReason")
   raise RuntimeError("Avatar preparation failed again; stop")
  time.sleep(5)
 else: raise RuntimeError("Avatar preparation not ready before timeout")
 receipt["avatar_status"]=st
 after_avatar=balance();receipt["balance_after_avatar"]=after_avatar;print("Avatar ready; balance:",after_avatar,flush=True)
 # Exactly one previously authorized proof; never retry a generation POST.
 task=req("/v1/avatar_videos",{"model":"gwm1_avatars","avatar":{"type":"custom","avatarId":aid},"speech":{"type":"text","text":SCRIPT,"voice":{"type":"preset","presetId":"victoria"}}})
 tid=task["id"];uuid.UUID(tid);receipt["task_id"]=tid;print("One video request accepted",flush=True)
 for i in range(120):
  task=req("/v1/tasks/"+tid)
  st=str(task.get("status","")).upper()
  if st=="SUCCEEDED":break
  if st in ("FAILED","CANCELLED","CANCELED"): 
   receipt["task_failure"]=task
   raise RuntimeError("Avatar video did not complete")
  time.sleep(5)
 else:raise RuntimeError("Video still processing; do not resubmit")
 url=task["output"][0]
 assert isinstance(url,str) and url.startswith("https://")
 with urllib.request.urlopen(url,timeout=60) as r:
  video=r.read(80_000_001)
 assert 0<len(video)<=80_000_000
 (ROOT/"presenter.mp4").write_bytes(video)
 receipt["video_sha256"]=hashlib.sha256(video).hexdigest()
 receipt["bytes"]=len(video)
 receipt["balance_after"]=balance()
 receipt["actual_credit_delta"]=before-receipt["balance_after"]
 print("Video completed; balance:",receipt["balance_after"],"; credit delta:",receipt["actual_credit_delta"],flush=True)
except Exception as e:
 print("Proof stopped:",type(e).__name__,str(e)[:180],flush=True)
 receipt["failure_type"]=type(e).__name__
 receipt["failure_message"]=str(e)[:180]
 try: receipt["balance_after"]=balance(); print("Final balance:",receipt["balance_after"],flush=True)
 except Exception:pass
 raise
finally:
 encrypt()
