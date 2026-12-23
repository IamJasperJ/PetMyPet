"""Test a disposable instance, without touching the user's sessions or IDE hooks."""
import os,subprocess,tempfile,time,sys,json
from pathlib import Path
bin=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
 env=dict(os.environ,PETMYPET_HOME=tmp,CODEX_HOME=tmp)
 first=subprocess.Popen([bin],env=env)
 try:
  time.sleep(3)
  assert first.poll() is None
  second=subprocess.run([bin],env=env,timeout=8,check=True)
  assert first.poll() is None
  subprocess.run([bin,'emit','fixture','working','instance'],env=env,timeout=8,check=True)
  for _ in range(40):
   if not list((Path(tmp)/'Events').glob('*.json')):break
   time.sleep(.2)
  assert not list((Path(tmp)/'Events').glob('*.json'))
  print('Singleton and CLI passthrough passed')
 finally:
  first.terminate()
  first.wait(timeout=8)
