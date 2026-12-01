# SyncModules_Server

WebSocket server relaying SyncModules between clients. Each instance keeps a copy of its modules, sent to the clients joining it later.

## Run
```
npm install
node ./index.js [port=3000] [https=true] [httpsPort=443] [key=path] [cert=path]
```
- `port`: WebSocket port without https ( default 3000 ).
- `https=true`: secure WebSocket through an HTTPS server on `httpsPort` ( default 443 ), with the `key` and `cert` files ( defaults in `HTTPSServer.js` ).

An instance with UUID `00000000-0000-0000-0000-000000000000` always exists: clients join it by default.

## Protocol
1. The client sends `{ UUID }` as its first message; the server answers `INSTANCE_LIST`.
2. Then every message is `{ scope, senderUUID, payload }`, JSON. The server uses the identified UUID as sender.

`SYSTEM` payloads `{ command, data }`:
| command | data | |
|---|---|---|
| `INSTANCE_LIST` | `{ instancesList }` | server to clients, on connection and after add / remove |
| `INSTANCE_ADD` | `{ instanceUUID }` | creates the instance ( kept if it exists ) |
| `INSTANCE_REMOVE` | `{ instanceUUID }` | its users leave it, then it is removed |
| `INSTANCE_JOIN` | `{ instanceUUID }` | leaves the current instance, joins, receives the instance state |
| `INSTANCE_LEAVE` | `{ instanceUUID }` | |
| `INSTANCE_CLEAR` | `{ instanceUUID }` | removes every module of the instance ( synced ) |

`MODULE` payloads are SyncModules payloads `{ moduleUUID, timestamp, command, data }`: applied to the sender's instance, then forwarded to its other users.

Malformed messages, unknown commands and unknown instances are ignored with a warning.

## Dependencies
- `SyncModules` submodule: the server imports `SyncModules/index.js` so it knows every module type.
- `ws`.
