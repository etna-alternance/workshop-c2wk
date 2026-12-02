// src/infrastructure/memoryTodos.js
export const memoryTodos = (todos = []) => ({
    getAll: () => todos,
    saveAll: (next) => {
        todos = next
    },
})
