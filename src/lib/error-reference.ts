/**
 * A short code that ties what someone sees ("Something went wrong … reference
 * k3f9x2") to the line in the server log that says why. Random, so it says
 * nothing about the person or the data.
 */
export function errorReference(): string {
  return Math.random().toString(36).slice(2, 8).padEnd(6, "0");
}
