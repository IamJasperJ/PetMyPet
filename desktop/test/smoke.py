"""Run the release binary with isolated event and model folders. Only use mock runtimes."""
from pathlib import Path
import tempfile, subprocess, os, json, shutil, sys
binary=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
out.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory() as t:
    root=Path(t)
    env=dict(os.environ,PETMYPET_HOME=t,CODEX_HOME=str(root/'codex'))
    for kind in ['live2d','spine']:
        p=root/'Pets'/kind
        (p/'rig').mkdir(parents=True)
        shutil.copyfile(Path(__file__).parents[1]/'src-tauri/icons/128x128.png',p/'preview.png')
        (p/'pet.json').write_text(json.dumps(dict(displayName=kind,spritesheetPath='preview.png')))
        (p/'rig/rig.json').write_text(json.dumps(dict(model='pet.json',engine=kind,atlas='pet.atlas',motions={'0':'idle'})))
        (p/'rig/pet.json').write_text('{"ok":true}')
        (p/'rig/pet.atlas').write_text('test')
    r=root/'Runtimes'
    r.mkdir()
    for f in ['live2dcubismcore.min.js','cubism4.min.js']:
        (r/f).write_text('/* mock */')
    (r/'pixi.min.js').write_text("""
window.PIXI={Application:class {view=document.createElement('canvas');stage={addChild(){}};start(){}stop(){}},
live2d:{Live2DModel:{async from(url){if(!(await (await fetch(url)).json()).ok)throw Error('model');return {
anchor:{set(){}},scale:{set(){}},position:{set(){}},motion(name){if(name!=='idle')throw Error('motion')},width:100,height:100}}}}}
""")
    (r/'spine-player.js').write_text("""
window.spine={SpinePlayer:class{constructor(_,cfg){fetch(cfg.atlas).then(r=>r.text()).then(s=>s==='test'?cfg.success(this):cfg.error())}
setAnimation(name){if(name!=='idle')throw Error('motion')}pause(){}play(){}}}
""")
    for mode in sys.argv[3:] or ['studio','data','habits','live2d','spine','fallback']:
        case=out/mode
        case.mkdir(exist_ok=True)
        args=[binary,'--smoke']
        if mode=='habits': args+=['--smoke-template']
        if mode=='studio':
            args+=['--smoke-template','--motion-test']
        if mode=='fallback':
            (r/'pixi.min.js').unlink()
        skin='miso' if mode in ['studio','data','habits'] else 'local/'+('live2d' if mode=='fallback' else mode)
        subprocess.run(args,cwd=case,env=dict(env,PET_PAGE={'studio':'3','data':'8','habits':'4'}.get(mode,'0'),PET_TEST_SKIN=skin),check=True,timeout=35)
        for name in ['pet','settings']:
            report=json.loads((case/'build'/f'{name}.txt').read_text())
            print(mode,name,report['model'],report['images'],flush=True)
            assert report['model']==(mode in ('live2d','spine')), report
            if mode=='habits': assert report.get('diagnostic')==('rules-ok' if name=='settings' else 'preview-ok'),report
            if name=='settings' and mode=='studio': assert report['images']>=16,report
            if name=='settings' and mode=='data': assert report.get('diagnostic')=='backup-ok',report
