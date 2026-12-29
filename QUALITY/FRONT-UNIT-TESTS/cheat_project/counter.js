// counter.js
export const setupCounter = (element) => {
    let count = 0

    const render = () => {
        element.textContent = `count is ${count}`
    }

    element.addEventListener('click', () => {
        count++
        render()
    })

    render()
}
