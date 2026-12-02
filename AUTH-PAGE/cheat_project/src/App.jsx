// src/App.jsx
import { useSelector } from 'react-redux'

import Login from './Login.jsx'
import Profile from './Profile.jsx'

const App = () => {
    const token = useSelector((state) => state.auth.token)

    return token ? <Profile /> : <Login />
}

export default App
