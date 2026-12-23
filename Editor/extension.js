const vscode = require('vscode')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomUUID} = require('node:crypto')
const home = require('node:os').homedir()
const data = process.platform === 'win32'
  ? process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  : process.platform === 'darwin'
    ? path.join(home, 'Library', 'Application Support')
    : process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
const base = process.env.PETMYPET_HOME || path.join(data, 'PetMyPet')
const root = path.join(base,'Events')
const tool = /cursor/i.test(vscode.env.appName) || /cursor/i.test(vscode.env.uriScheme) ? 'cursor' : 'vscode'
const health = path.join(base,'Connections',tool)
const version = '0.2.0'
let closed=false, pending=false, lastProbe=''
async function write(name, payload) {
  const file=path.join(health,name)
  const tmp=file+'.'+randomUUID()+'.tmp'
  await fs.writeFile(tmp,JSON.stringify(payload))
  await fs.rename(tmp,file)
}
async function pulse() {
  if(closed || pending) return
  pending=true
  try {
    await fs.mkdir(health,{recursive:true})
    const now=Date.now()
    const probe=await fs.readFile(path.join(health,'probe'),'utf8').catch(()=>null)
    const echo=probe && /^[0-9a-f-]{36}$/.test(probe)?probe:''
    const status={version,tool,time:now/1000,pid:process.pid}
    if(!closed)await write('heartbeat.json',status)
    if(echo && echo!==lastProbe && !closed) {
      await write('reply.json',{...status,nonce:echo})
      lastProbe=echo
    }
  } catch(error){ console.warn('PetMyPet',error.message) }
  finally {pending=false}
}
const ids = new WeakMap()
async function emit(task, state) {
  if (!ids.has(task)) ids.set(task, randomUUID())
  const file = path.join(root, randomUUID())
  const event = {source:tool==='cursor'?'Cursor':'VS Code', session:ids.get(task), label:task.task?.name || task.name,  state, time:Date.now()/1000}
  await fs.mkdir(root,{recursive:true})
  await fs.writeFile(file+'.tmp', JSON.stringify(event))
  await fs.rename(file+'.tmp',file+'.json')
}
exports.activate = ctx => {
  closed=false
  const ready=pulse()
  const timer=setInterval(pulse,4000)
  timer.unref?.()
  ctx.subscriptions.push({dispose(){closed=true;clearInterval(timer)}})
  const send = (task,state) => emit(task,state).catch(err=>console.warn('PetMyPet',err.message))
  ctx.subscriptions.push(
    vscode.tasks.onDidStartTaskProcess(e=>send(e.execution,'working')),
    vscode.tasks.onDidEndTaskProcess(e=>send(e.execution,e.exitCode===undefined?'idle':e.exitCode===0?'done':'failed')),
    vscode.debug.onDidStartDebugSession(s=>send(s,'working')),
    vscode.debug.onDidTerminateDebugSession(s=>send(s,'idle'))
  )
  return ready
}
