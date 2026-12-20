import type { BillParticipant } from "./bill";

type ParticipantIdentity = Pick<BillParticipant, "id" | "name">;

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

export function getParticipantInitials(
  participant: ParticipantIdentity,
  participants: ParticipantIdentity[],
): string {
  const name = firstName(participant.name);
  if (!name) {
    const index = participants
      .filter((person) => !firstName(person.name))
      .findIndex((person) => person.id === participant.id);
    return index > 0 ? `?${index + 1}` : "?";
  }

  const normalizedName = name.toLowerCase();
  let length = 1;
  while (length < name.length) {
    const prefix = normalizedName.slice(0, length);
    const hasConflict = participants.some(
      (person) =>
        person.id !== participant.id &&
        firstName(person.name).toLowerCase().startsWith(prefix),
    );
    if (!hasConflict) break;
    length += 1;
  }

  const initials = name.slice(0, length).toUpperCase();
  const hasConflict = participants.some(
    (person) =>
      person.id !== participant.id &&
      firstName(person.name)
        .toLowerCase()
        .startsWith(initials.toLowerCase()),
  );
  if (!hasConflict) return initials;

  const sameNameIndex = participants
    .filter(
      (person) =>
        firstName(person.name).toLowerCase() === normalizedName,
    )
    .findIndex((person) => person.id === participant.id);
  return `${name.toUpperCase()}${sameNameIndex + 1}`;
}
