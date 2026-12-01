import InstancesRegistry from "./InstancesRegistry.js";
import ServerNetwork from "./ServerNetwork.js";

const SCOPES = {
	SYSTEM: "SYSTEM",
	INSTANCE: "INSTANCE",
	MODULE: "MODULE",
};

/// sender UUID of server messages, and UUID of the default instance joined by the clients
const SERVER_UUID = "00000000-0000-0000-0000-000000000000";
const DEFAULT_INSTANCE_UUID = "00000000-0000-0000-0000-000000000000";

/**
 * Routes client messages `{ scope, senderUUID, payload }`:
 * - SYSTEM payloads go to the InstancesRegistry,
 * - MODULE payloads are applied to the sender's instance and forwarded to its other users.
 * The sender is the identified connection; the senderUUID field of the message is ignored.
 * Malformed messages are ignored with a warning.
 */
export default class ServerManager {
	#serverNetwork = new ServerNetwork( );
	#instancesRegistry = new InstancesRegistry( );
	#users = new Set( ); /// UUID;
	#broadcastFn;

	constructor ( ) {
		this.#broadcastFn = this.#serverNetwork.broadcast;
		this.#instancesRegistry.setOutputFn( ( clientUUIDs, payload ) => {
			const message = this.#createMessage( SCOPES.SYSTEM, payload );
			this.#broadcastFn( clientUUIDs, message );
		} );

		this.#instancesRegistry.setInstanceOutputFn( ( clientUUIDs, payload ) => {
			const message = this.#createMessage( SCOPES.MODULE, payload );
			this.#broadcastFn( clientUUIDs, message );
		} );

		this.#serverNetwork.setSystemCallbacks( {
			onNewClient: ( userUUID ) => {
				this.#users.add( userUUID );
				this.#instancesRegistry.addUser( userUUID );
			},
			onClose: ( userUUID ) => {
				this.#users.delete( userUUID );
				this.#instancesRegistry.removeUser( userUUID );
			},
			onMessage: ( userUUID, message ) => this.#onMessage( userUUID, message ),
		} );

		this.#instancesRegistry.addInstance( DEFAULT_INSTANCE_UUID );
	}

	/**
	 * @param {Object} config - see ServerNetwork.start
	 */
	start ( config ) {
		this.#serverNetwork.start( config );
	}

	/**
	 * @param {string} scope
	 * @param {Object} payload
	 * @param {string} [senderUUID]
	 * @returns {string}
	 */
	#createMessage ( scope, payload, senderUUID = SERVER_UUID ) {
		const messageData = {
			scope,
			senderUUID,
			payload,
		};

		return JSON.stringify( messageData );
	}

	/**
	 * @param {string} userUUID - identified sender
	 * @param {string} message
	 */
	#onMessage ( userUUID, message ) {
		let messageData;
		try {
			messageData = JSON.parse( message );
		} catch ( error ) {
			console.warn( `ServerManager - ${ userUUID } - message is not JSON, ignored` );
			return;
		}

		const { scope, payload } = messageData ?? { };
		if ( typeof payload != "object" || payload === null ) {
			console.warn( `ServerManager - ${ userUUID } - message without payload, ignored` );
			return;
		}

		switch ( scope ) {
			case SCOPES.SYSTEM:
				this.#instancesRegistry.input( payload, userUUID );
				break;
			case SCOPES.MODULE:
				this.#onModuleMessage( userUUID, payload );
				break;
			default:
				console.warn( `ServerManager - ${ userUUID } - unknown scope ${ scope }, ignored` );
		}
	}

	/**
	 * @param {string} senderUUID
	 * @param {Object} payload
	 */
	#onModuleMessage ( senderUUID, payload ) {
		const instance = this.#instancesRegistry.userInstance( senderUUID );
		if ( instance === undefined )
			return;

		instance.input( payload );

		/// transfer message to instance users
		const message = this.#createMessage( SCOPES.MODULE, payload, senderUUID );
		const targetUUIDs = instance.users.filter( userUUID => userUUID != senderUUID );
		this.#broadcastFn( targetUUIDs, message );
	}
}

/// MESSAGE : { SENDERUUID, SCOPE, PAYLOAD }
/// PAYLOAD : { MODULEUUID, COMMAND, DATA }
/// COMMAND: string || uint
/// DATA: COMMAND dependent
