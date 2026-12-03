/** Typed errors. `code` survives a trip through a worker, `instanceof` alone would not. */
export class PlanckError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = code;
    this.code = code;
  }
}

/** AES-GCM did not open: wrong password, or the stored record was changed. The two look the same. */
export class WrongPassword extends PlanckError {
  constructor() {
    super('WrongPassword', 'Wrong password, or the stored key was changed.');
  }
}

/** The stored record does not have the one shape this version writes. */
export class BadSealedKey extends PlanckError {
  constructor(detail: string) {
    super('BadSealedKey', `The stored key is not valid: ${detail}.`);
  }
}

/** The message never repeats the words that were typed. */
export class BadPhrase extends PlanckError {
  constructor(detail: string) {
    super('BadPhrase', `Not a valid recovery phrase: ${detail}.`);
  }
}

/** The journal could not be written, or it does not hold the entry this signature needs. Nothing was signed. */
export class JournalError extends PlanckError {
  constructor(detail: string) {
    super('JournalError', `Nothing was signed: ${detail}.`);
  }
}

export class WorkerTimeout extends PlanckError {
  constructor(op: string, ms: number) {
    super('WorkerTimeout', `${op} did not finish within ${ms} ms.`);
  }
}

export class WorkerStopped extends PlanckError {
  constructor(detail: string) {
    super('WorkerStopped', detail);
  }
}
