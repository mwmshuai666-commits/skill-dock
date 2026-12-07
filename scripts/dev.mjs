import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import electron from 'electron'

const server = await createServer()
await server.listen()
const child = spawn(electron, ['.'], { env: { ...process.env, SKILL_DOCK_DEV: '1' }, stdio: 'inherit' })
child.once('error', async error => {
  console.error(error.message)
  await server.close()
  process.exitCode = 1
})
child.once('exit', async code => {
  await server.close()
  process.exitCode = code ?? 0
})
process.once('SIGINT', () => child.kill())
