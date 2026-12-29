export const shipping = (weight, country, express) => {
  if (weight > 0) {
    if (country === 'FR') {
      if (express) {
        if (weight <= 20) {
          return 15
        } else {
          return 30
        }
      } else {
        if (weight <= 20) {
          return 5
        } else {
          return 10
        }
      }
    } else {
      if (express) {
        if (weight <= 20) {
          return 40
        } else {
          return 80
        }
      } else {
        if (weight <= 20) {
          return 20
        } else {
          return 40
        }
      }
    }
  }
  return 0
}
