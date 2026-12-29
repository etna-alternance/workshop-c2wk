// src/domain/todo.js
export const createTodo = (title) => {
    const clean = title.trim()

    if (clean === '') {
        throw new Error('the title is empty')
    }

    return { id: crypto.randomUUID(), title: clean }
}
