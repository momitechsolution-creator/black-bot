// BLACK SHADOW WhatsApp Bot
// Creator: Mozim Ali Chaudhry
// Brand: Momi Sarkar
// WhatsApp: 03363958385
// Website: https://momi-sarkar.web.app

const {
   spawn
} = require('child_process')
const path = require('path')

function start() {
   let args = [path.join(__dirname, 'main.js'), ...process.argv.slice(2)]
   console.log([process.argv[0], ...args].join('\n'))
   let p = spawn(process.argv[0], args, {
         stdio: ['inherit', 'inherit', 'inherit', 'ipc']
      })
      .on('message', data => {
         if (data == 'reset') {
            console.log('Restarting BLACK SHADOW...')
            p.kill()
            start()
            delete p
         }
      })
      .on('exit', code => {
         console.error('Exited with code:', code)
         if (code === 2) return
         if (code == '.' || code == 1 || code == 0) start()
      })
}
start()
