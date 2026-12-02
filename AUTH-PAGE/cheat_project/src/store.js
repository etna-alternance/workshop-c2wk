// src/store.js
import { configureStore, createSlice } from '@reduxjs/toolkit'

export const authSlice = createSlice({
    name: 'auth',
    initialState: {
        token: null,
        username: null,
    },
    reducers: {
        loggedIn: (state, action) => {
            state.token = action.payload.token
            state.username = action.payload.username
        },
        loggedOut: (state) => {
            state.token = null
            state.username = null
        },
    },
})

export const { loggedIn, loggedOut } = authSlice.actions

export const store = configureStore({
    reducer: {
        auth: authSlice.reducer,
    },
})
