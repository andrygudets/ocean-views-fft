/* What every kind of the ocean gets from its host: host.fail(text) — shows an error (the ocean throws right after it), host.L(en, ru) — picks the language of the messages */
const L = host.L || (en => en);
function fail(msg){ if (host.fail) host.fail(msg); throw new Error(msg); }
