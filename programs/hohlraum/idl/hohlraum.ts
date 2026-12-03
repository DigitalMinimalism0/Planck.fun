/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/hohlraum.json`.
 */
export type Hohlraum = {
  "address": "Gw6x745AsjGqVZNej29oifea7tQ8AnNMj8gY1g2BxdXr",
  "metadata": {
    "name": "hohlraum",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Hash-locked one-time vaults (WOTS, SHA-256) for Planck.fun"
  },
  "instructions": [
    {
      "name": "cancelBuffer",
      "docs": [
        "Closes a buffer. Allowed while nothing is written, or once the vault is a tombstone."
      ],
      "discriminator": [
        144,
        238,
        213,
        47,
        20,
        44,
        201,
        172
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "vault",
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "buffer",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "forwardSol",
      "docs": [
        "Moves SOL left in a tombstone to its next vault. Any signer may call it."
      ],
      "discriminator": [
        204,
        39,
        200,
        198,
        174,
        133,
        198,
        246
      ],
      "accounts": [
        {
          "name": "executor",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "nextVault",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "forwardToken",
      "docs": [
        "Moves the full balance of a token left in a tombstone to its next vault. Any signer may call it."
      ],
      "discriminator": [
        157,
        83,
        112,
        33,
        191,
        50,
        171,
        37
      ],
      "accounts": [
        {
          "name": "executor",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault"
        },
        {
          "name": "nextVault"
        },
        {
          "name": "mint"
        },
        {
          "name": "vaultAta",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "nextAta",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "initBuffer",
      "docs": [
        "Starts a buffer that will hold the signature and its parameters."
      ],
      "discriminator": [
        123,
        211,
        233,
        210,
        166,
        139,
        218,
        60
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault"
        },
        {
          "name": "buffer",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  117,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "payer"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "recipient",
          "type": "pubkey"
        },
        {
          "name": "mint",
          "type": "pubkey"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "next",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "open",
      "docs": [
        "Creates the vault account. Anyone may call it. SOL already on the address stays there."
      ],
      "discriminator": [
        228,
        220,
        155,
        71,
        199,
        189,
        60,
        45
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  104,
                  108,
                  114,
                  97,
                  117,
                  109
                ]
              },
              {
                "kind": "arg",
                "path": "vaultId"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "vaultId",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "skip",
      "docs": [
        "Gives up on a signed payment that could not be made for SKIP_DELAY seconds, for example",
        "because the token is frozen. Nobody is paid. The vault becomes a tombstone and everything",
        "in it can move on to the signed next vault. Any signer may call it. The delay protects",
        "payments that do work: anyone can execute those first."
      ],
      "discriminator": [
        154,
        63,
        181,
        53,
        19,
        26,
        117,
        45
      ],
      "accounts": [
        {
          "name": "executor",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "buffer",
          "writable": true
        },
        {
          "name": "payer",
          "writable": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "nextVault",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "withdrawSol",
      "docs": [
        "Pays `amount` lamports to the recipient and the rest to the next vault. Any signer may call it."
      ],
      "discriminator": [
        145,
        131,
        74,
        136,
        65,
        137,
        42,
        38
      ],
      "accounts": [
        {
          "name": "executor",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "buffer",
          "writable": true
        },
        {
          "name": "payer",
          "writable": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "recipient",
          "writable": true
        },
        {
          "name": "nextVault",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "withdrawToken",
      "docs": [
        "Pays `amount` of a token to the recipient, the rest of that token and the SOL to the next vault."
      ],
      "discriminator": [
        136,
        235,
        181,
        5,
        101,
        109,
        57,
        81
      ],
      "accounts": [
        {
          "name": "executor",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "buffer",
          "writable": true
        },
        {
          "name": "payer",
          "writable": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "recipient"
        },
        {
          "name": "nextVault",
          "writable": true
        },
        {
          "name": "mint"
        },
        {
          "name": "vaultAta",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "recipientAta",
          "writable": true
        },
        {
          "name": "nextAta",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "writeChunk",
      "docs": [
        "Appends part of the signature. Bytes on chain never change: they are the public record that",
        "this vault has signed. Writing the same bytes again is allowed, so retries are safe."
      ],
      "discriminator": [
        93,
        141,
        167,
        15,
        209,
        133,
        137,
        51
      ],
      "accounts": [
        {
          "name": "payer",
          "signer": true,
          "relations": [
            "buffer"
          ]
        },
        {
          "name": "buffer",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "offset",
          "type": "u16"
        },
        {
          "name": "bytes",
          "type": "bytes"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "buffer",
      "discriminator": [
        115,
        5,
        212,
        192,
        85,
        30,
        46,
        41
      ]
    },
    {
      "name": "vault",
      "discriminator": [
        211,
        8,
        232,
        43,
        2,
        152,
        117,
        119
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "notActive",
      "msg": "The vault is not active"
    },
    {
      "code": 6001,
      "name": "notTombstone",
      "msg": "The vault is not a tombstone"
    },
    {
      "code": 6002,
      "name": "nextIsSelf",
      "msg": "The next vault must be a different vault"
    },
    {
      "code": 6003,
      "name": "badRecipient",
      "msg": "This recipient is not allowed or does not match the signed one"
    },
    {
      "code": 6004,
      "name": "gap",
      "msg": "The chunk would leave a gap"
    },
    {
      "code": 6005,
      "name": "tooLong",
      "msg": "The chunk goes past the end of the signature"
    },
    {
      "code": 6006,
      "name": "incomplete",
      "msg": "The signature is not fully written"
    },
    {
      "code": 6007,
      "name": "badSignature",
      "msg": "The signature does not open this vault"
    },
    {
      "code": 6008,
      "name": "wrongMint",
      "msg": "The mint does not match the signed one"
    },
    {
      "code": 6009,
      "name": "badNext",
      "msg": "The next vault account does not match the signed one"
    },
    {
      "code": 6010,
      "name": "insufficientFunds",
      "msg": "The vault holds less than the signed amount"
    },
    {
      "code": 6011,
      "name": "badTokenAccount",
      "msg": "This is not the associated token account"
    },
    {
      "code": 6012,
      "name": "nothingToForward",
      "msg": "There is nothing to forward"
    },
    {
      "code": 6013,
      "name": "belowRent",
      "msg": "The target would stay below the rent minimum"
    },
    {
      "code": 6014,
      "name": "bufferInUse",
      "msg": "The buffer holds signature bytes and its vault is still active"
    },
    {
      "code": 6015,
      "name": "mismatch",
      "msg": "Bytes that are already written cannot be changed"
    },
    {
      "code": 6016,
      "name": "tooEarly",
      "msg": "The payment can be skipped 7 days after the buffer was completed"
    },
    {
      "code": 6017,
      "name": "badClock",
      "msg": "The cluster clock is not set"
    }
  ],
  "types": [
    {
      "name": "buffer",
      "docs": [
        "`vault` sits at byte 8 of the account, so buffers of a vault can be found with memcmp."
      ],
      "serialization": "bytemuck",
      "repr": {
        "kind": "c"
      },
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "payer",
            "type": "pubkey"
          },
          {
            "name": "recipient",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "docs": [
              "Zero for SOL."
            ],
            "type": "pubkey"
          },
          {
            "name": "next",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "completedAt",
            "docs": [
              "Unix time at which the last byte was written. Zero until then, never changed afterwards."
            ],
            "type": "i64"
          },
          {
            "name": "written",
            "type": "u16"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "pad",
            "type": {
              "array": [
                "u8",
                5
              ]
            }
          },
          {
            "name": "sig",
            "type": {
              "array": [
                "u8",
                2176
              ]
            }
          }
        ]
      }
    },
    {
      "name": "vault",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vaultId",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "state",
            "type": {
              "defined": {
                "name": "vaultState"
              }
            }
          },
          {
            "name": "next",
            "docs": [
              "The next vault's id. Zero until the vault becomes a tombstone."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "vaultState",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "tombstone"
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "bufferSeed",
      "type": "bytes",
      "value": "[98, 117, 102, 102, 101, 114]"
    },
    {
      "name": "skipDelay",
      "docs": [
        "Seconds between the completion of a buffer and the moment its payment may be skipped."
      ],
      "type": "i64",
      "value": "604800"
    },
    {
      "name": "vaultSeed",
      "type": "bytes",
      "value": "[104, 111, 104, 108, 114, 97, 117, 109]"
    }
  ]
};
