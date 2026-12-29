// auth.js
import crypto from 'crypto'
import jwt from 'jsonwebtoken'

// password: scrypt with a random salt, saved as "salt:hash"
export const hashPassword = (password) => {
    const salt = crypto.randomBytes(16).toString('hex')

    return `${salt}:${crypto.scryptSync(password, salt, 32).toString('hex')}`
}

export const checkPassword = (password, saved) => {
    const [salt, hash] = saved.split(':')
    const expected = Buffer.from(hash, 'hex')

    return crypto.timingSafeEqual(crypto.scryptSync(password, salt, 32), expected)
}

// the real token, 1 hour, into an httpOnly cookie
export const sendToken = (res, user) => {
    const token = jwt.sign({ name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' })

    res.cookie('token', token, { httpOnly: true })

    return res.status(200).json({ name: user.name, role: user.role })
}

// who is the real token of the cookie ? null if there is none or if it's the temporary one
export const readToken = (req) => {
    try {
        const user = jwt.verify(req.cookies?.token || "", process.env.JWT_SECRET)

        return user.step ? null : user
    } catch (err) {
        return null
    }
}
