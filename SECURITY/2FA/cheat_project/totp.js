// totp.js
import { generateSecret, generateURI, verify } from 'otplib'
import QRCode from 'qrcode'

// we accept the code of the step before and the step after (30 seconds each)
const TOLERANCE = 30

export const newSecret = () => generateSecret()

// the otpauth:// link that the authenticator apps read from the QR code
export const newUri = (name, secret) => generateURI({ issuer: 'ETNA', label: name, secret })

// the same link drawn with blocks that we can print into a terminal
export const qrToTerminal = (uri) => QRCode.toString(uri, { type: 'terminal', small: true })

// the result is { valid: false } or { valid: true, timeStep, ... }
// afterTimeStep refuses the steps that we already used
export const checkCode = async (secret, code, lastStep) => {
    try {
        return await verify({ secret, token: code, epochTolerance: TOLERANCE, afterTimeStep: lastStep })
    } catch (err) {
        // otplib throws when the code is not 6 digits, for us it's only a wrong code
        return { valid: false }
    }
}
