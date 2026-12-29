// src/Login.jsx
import { useState } from 'react'
import { useDispatch } from 'react-redux'

import { api } from './api.js'
import { loggedIn } from './store.js'

const Login = () => {
    const dispatch = useDispatch()

    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [message, setMessage] = useState('')

    const register = async () => {
        try {
            await api.post('/register', { username, password })

            setMessage('registered, you can log in')
        } catch (err) {
            setMessage(`register failed (${err.response?.status})`)
        }
    }

    const login = async () => {
        try {
            const res = await api.post('/login', { username, password })
            const me = await api.get('/me', {
                headers: { Authorization: `Bearer ${res.data.token}` },
            })

            dispatch(loggedIn({ token: res.data.token, username: me.data.username }))
        } catch (err) {
            setMessage(`login failed (${err.response?.status})`)
        }
    }

    return (
        <div>
            <input placeholder="username" value={username} onChange={(event) => setUsername(event.target.value)} />
            <input placeholder="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <button onClick={register}>Register</button>
            <button onClick={login}>Login</button>
            <p>{message}</p>
        </div>
    )
}

export default Login
