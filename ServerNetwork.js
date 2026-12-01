import { WebSocketServer, WebSocket } from "ws";
import HTTPSServer from "./HTTPSServer.js";

const CLOSING = {
	NORMAL: 1000,
	SHUTDOWN: 1001,
	POLICY_VIOLATION: 1008,
	INTERNAL_ERROR: 1011,
}

/**
 * @typedef {Object} SystemCallbacks
 * @property {( userUUID: string ) => void} onNewClient - client identified
 * @property {( userUUID: string ) => void} onClose - client disconnected
 * @property {( userUUID: string, message: string ) => void} onMessage - message from an identified client
 */

/**
 * WebSocket server. A client identifies with a first message `{ UUID }`, then its messages are
 * passed to onMessage with that UUID. A callback that throws is reported and never stops the server.
 */
export default class ServerNetwork {
	#server;
	#https;

	#clients = new Map( ); /// UUID -> socket
	#systemCallbacks;

	/**
	 * @param {{ port?: number, https?: boolean, httpsPort?: number, key?: string, cert?: string }} config
	 * - port: WebSocket port without https ( default 3000 )
	 * - https: serve wss through HTTPSServer ( httpsPort, key, cert, see HTTPSServer.js )
	 */
	start ( config = { } ) {
		const { port = 3000, https = false } = config;

		if ( https ) {
			this.#https = HTTPSServer( config );
			this.#server = new WebSocketServer( { server: this.#https } );
		}
		else {
			this.#server = new WebSocketServer( { port } );
			console.log( `ServerNetwork - listening on ${ port }` );
		}

		this.#server.on( "connection", ( socket ) => this.#handleConnection( socket ) );
		this.#server.on( "error", ( error ) => console.error( `ServerNetwork - server error`, error ) );

		process.on( "SIGINT", ( ) => this.#handleShutdown( ) );
		process.on( "SIGTERM", ( ) => this.#handleShutdown( ) );
	}

	/** @param {WebSocket} socket */
	#handleConnection ( socket ) {
		socket.on( "error", ( error ) => console.warn( `ServerNetwork - socket error`, error.message ) );
		socket.once( "message", ( message ) => this.#handleIdentification( socket, message ) );
	}

	/**
	 * @param {WebSocket} socket
	 * @param {string} message - `{ UUID }`
	 */
	#handleIdentification ( socket, message ) {
		let UUID;
		try {
			UUID = JSON.parse( message )?.UUID;
		} catch ( error ) {
			UUID = undefined;
		}

		if ( typeof UUID != "string" ) {
			console.log( "ServerNetwork - client failed to identify" );
			socket.close( CLOSING.POLICY_VIOLATION, "Identification required { UUID }" );
			return;
		}

		/// same UUID reconnecting: the previous connection is closed first
		if ( this.#clients.has( UUID ) ) {
			const previous = this.#clients.get( UUID );
			this.#handleClose( UUID, previous );
			previous.close( CLOSING.POLICY_VIOLATION, "Replaced by a new connection" );
		}

		console.log( `ServerNetwork - client identified ${ UUID }` );
		this.#clients.set( UUID, socket );
		this.#callback( "onNewClient", UUID );
		socket.on( "message", ( message ) => this.#callback( "onMessage", UUID, message.toString( ) ) );
		socket.on( "close", ( ) => this.#handleClose( UUID, socket ) );
	}

	/**
	 * @param {string} clientUUID
	 * @param {WebSocket} socket - ignored if the UUID now belongs to another connection
	 */
	#handleClose ( clientUUID, socket ) {
		if ( this.#clients.get( clientUUID ) !== socket )
			return;

		console.log( `ServerNetwork - client closed ${ clientUUID }` );

		this.#clients.delete( clientUUID );
		this.#callback( "onClose", clientUUID );
	}

	/**
	 * @param {keyof SystemCallbacks} name
	 * @param {...*} args
	 */
	#callback ( name, ...args ) {
		try {
			this.#systemCallbacks?.[ name ]?.( ...args );
		} catch ( error ) {
			console.error( `ServerNetwork - ${ name } failed`, error );
		}
	}

	#handleShutdown ( ) {
		this.#server?.clients.forEach( ( client ) => {
			client.close( CLOSING.SHUTDOWN, "Server shutting down" );
		} );

		this.#https?.close( );
		this.#server?.close( );
	}

	/**
	 * Sends to a client, ignored if it is not connected.
	 * @param {string} clientUUID
	 * @param {string} message
	 */
	#send ( clientUUID, message ) {
		const client = this.#clients.get( clientUUID );
		if ( client?.readyState !== WebSocket.OPEN )
			return;

		client.send( message );
	}

	/**
	 * @param {string[]} clientUUIDs
	 * @param {string} message
	 */
	#broadcast ( clientUUIDs, message ) {
		for ( const clientUUID of clientUUIDs ) {
			this.#send( clientUUID, message );
		}
	}

	/** @returns {( clientUUIDs: string[], message: string ) => void} */
	get broadcast ( ) {
		return this.#broadcast.bind( this );
	}

	/** @param {SystemCallbacks} callbacks */
	setSystemCallbacks ( callbacks ) {
		this.#systemCallbacks = callbacks;
	}
}

/// MESSAGE : { HEADER, PAYLOAD }
/// HEADER : { SENDERUUID, SCOPE }
/// PAYLOAD : { MODULEUUID, COMMAND, DATA }
/// COMMAND: string || uint
/// DATA: COMMAND dependent

/// Bufferized
/// HEADER : [ UUID: 16 bytes, SCOPE: 4 bytes ]
/// PAYLOAD : [ COMMAND: 4 bytes, DATA: (4 bytes + size(DATA)) ]
/// DATA: [ SIZE, ... ]
