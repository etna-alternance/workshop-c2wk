// src/ui/App.jsx
import { useState } from 'react'

import { addTodo, listTodos } from '../application/todos.js'

const App = ({ repository }) => {
    const [todos, setTodos] = useState(() => listTodos(repository))
    const [title, setTitle] = useState('')
    const [error, setError] = useState(null)

    const onSubmit = (event) => {
        event.preventDefault()

        try {
            addTodo(repository, title)
        } catch (err) {
            setError(err.message)
            return
        }

        setTodos(listTodos(repository))
        setTitle('')
        setError(null)
    }

    return (
        <form onSubmit={onSubmit}>
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
            <button>Add</button>
            {error && <p>{error}</p>}

            <ul>
                {todos.map((todo) => <li key={todo.id}>{todo.title}</li>)}
            </ul>
        </form>
    )
}

export default App
