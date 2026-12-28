"""Test a disposable instance, without touching the user's pet library."""
import os,subprocess,tempfile,time,sys
from pathlib import Path
bin=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
 env=dict(os.environ,PETMYPET_HOME=tmp)
 first=subprocess.Popen([bin],env=env)
 try:
  time.sleep(3)
  assert first.poll() is None
  second=subprocess.run([bin],env=env,timeout=8,check=True)
  assert first.poll() is None
  print('Singleton passed')
 finally:
  first.terminate()
  first.wait(timeout=8)
