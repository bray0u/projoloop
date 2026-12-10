const ROLES = ['combobox', 'option'];

export function inListBox(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    ROLES.includes(target.getAttribute('role') ?? '')
  );
}
