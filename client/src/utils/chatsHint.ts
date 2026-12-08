// Only a layout hint: whether to hold space for the chat list while it loads.
const KEY = 'helpdesk:has-chats'

export function readChatsHint() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function saveChatsHint(hasChats: boolean) {
  try {
    localStorage.setItem(KEY, hasChats ? '1' : '0')
  } catch {
    // Storage can be blocked; the page still works without the hint.
  }
}
