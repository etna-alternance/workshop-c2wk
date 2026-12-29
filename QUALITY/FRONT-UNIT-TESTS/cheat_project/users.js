// users.js
export const showUsers = async (element) => {
    const res = await fetch('http://localhost:8080/users')
    const users = await res.json()

    for (const user of users) {
        const li = document.createElement('li')
        li.textContent = user.name

        element.append(li)
    }
}
