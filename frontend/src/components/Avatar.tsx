// A round badge with the developer's initial. The colour is picked from the id,
// so each developer always gets the same colour.
const COLOURS = ["avatar-red", "avatar-teal", "avatar-violet", "avatar-yellow"];

export default function Avatar({ id, name }: { id?: number; name?: string }) {
  if (id === undefined || !name) return <span className="avatar avatar-empty">–</span>;
  return <span className={`avatar ${COLOURS[(id - 1) % COLOURS.length]}`}>{name[0]}</span>;
}
