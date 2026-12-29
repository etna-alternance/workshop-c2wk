// code.js
import { generate } from 'otplib'

// node code.js <secret> [seconds]: the code of the secret, like the phone does
// (with a number of seconds, the code of that many seconds from now)
const [secret, seconds = 0] = process.argv.slice(2)

console.log(await generate({ secret, epoch: Math.floor(Date.now() / 1000) + Number(seconds) }))
