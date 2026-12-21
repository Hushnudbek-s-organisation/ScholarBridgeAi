// Carry a reminder through the existing lazy #tasks/tasks navigation. Never
// persist a student's selection or fetch a task directly from a link.
const eventName = "scholarbridge:open-task";
let pending: { owner: number; id: number; expires: number } | null = null;

export function followTaskReminder(owner: number, link: string | null) {
  const match = link?.match(/^\/tasks\?task=(\d+)(?:&|$)/);
  if (match) requestTaskFocus(owner, Number(match[1]));
}

export function requestTaskFocus(owner: number, id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return;
  pending = { owner, id, expires: Date.now() + 30000 };
  window.dispatchEvent(new Event(eventName));
}

export function listenForTaskReminder(owner: number, reveal: (id: number) => void) {
  let live = true;
  const open = () => {
    if (!live || !pending || owner !== pending.owner) return;
    const { id, expires } = pending;
    pending = null;
    if (Date.now() < expires) reveal(id);
  };
  window.addEventListener(eventName, open);
  queueMicrotask(open);
  return () => {
    live = false;
    window.removeEventListener(eventName, open);
  };
}
