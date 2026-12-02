// src/Profile.jsx
import { useDispatch, useSelector } from 'react-redux'

import { loggedOut } from './store.js'

const Profile = () => {
    const username = useSelector((state) => state.auth.username)
    const dispatch = useDispatch()

    return (
        <div>
            <p>hello {username}</p>
            <button onClick={() => dispatch(loggedOut())}>Logout</button>
        </div>
    )
}

export default Profile
