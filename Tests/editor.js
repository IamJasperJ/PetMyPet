// Exercise both extension hosts, including the real probe/response file protocol.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {randomUUID} = require('node:crypto')
const home = fs.mkdtempSync(path.join(os.tmpdir(),'pet-editor-'))
process.env.PETMYPET_HOME = home
const Module = require('node:module')
const original = Module._load
async function test(name,tool) {
  const handlers = {}
  const listen = key => callback => { handlers[key] = callback }
  const vscode = {
    env:{appName:name},
    tasks:{onDidStartTaskProcess:listen('start'),onDidEndTaskProcess:listen('end')},
    debug:{onDidStartDebugSession:listen('debug'),onDidTerminateDebugSession:listen('stop')}
  }
  const folder=path.join(home,'Connections',tool)
  fs.mkdirSync(folder,{recursive:true})
  const nonce=randomUUID()
  fs.writeFileSync(path.join(folder,'probe'),nonce)
  Module._load = function(id,...rest) {
    if(id==='vscode')return vscode
    return original.call(this,id,...rest)
  }
  delete require.cache[require.resolve('../Editor/extension')]
  const subscriptions=[]
  try { await require('../Editor/extension').activate({subscriptions}) } finally {Module._load=original}
  const heartbeat=JSON.parse(fs.readFileSync(path.join(folder,'heartbeat.json')))
  assert.equal(heartbeat.tool,tool)
  assert.equal(heartbeat.version,require('../Editor/package.json').version)
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder,'reply.json'))).nonce,nonce)
  const execution = {}
  await handlers.start({execution})
  await handlers.end({execution,exitCode:1})
  await handlers.debug(execution)
  await handlers.stop(execution)
  const dir = path.join(home,'Events')
  // Writers publish only after atomic rename. Ignore incomplete events like the Rust consumer.
  fs.writeFileSync(path.join(dir,tool+'.tmp'),'{')
  const events = fs.readdirSync(dir).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(path.join(dir,f)))).filter(e=>e.source===name)
  assert.deepEqual(events.map(e=>e.state).sort(),['failed','idle','working','working'])
  assert.equal(new Set(events.map(e=>e.session)).size,1)
  subscriptions.forEach(s=>s?.dispose())
  console.log(name,'activation, heartbeat, nonce and events passed')
}
test('VS Code','vscode').then(()=>test('Cursor','cursor')).finally(()=>fs.rmSync(home,{recursive:true,force:true}))
