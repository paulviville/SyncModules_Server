import Instance from "./Instance.js";

const INSTANCE_COMMANDS = {
	INSTANCE_LIST: "INSTANCE_LIST",
	INSTANCE_ADD: "INSTANCE_ADD",
	INSTANCE_REMOVE: "INSTANCE_REMOVE",
	INSTANCE_JOIN: "INSTANCE_JOIN",
	INSTANCE_LEAVE: "INSTANCE_LEAVE",
	INSTANCE_CLEAR: "INSTANCE_CLEAR",
}

/**
 * Instances and the instance of each connected user ( one at most ).
 *
 * SYSTEM payloads `{ command, data }`:
 * - INSTANCE_ADD `{ instanceUUID }`, INSTANCE_REMOVE `{ instanceUUID }`: answered to every user with INSTANCE_LIST,
 * - INSTANCE_JOIN `{ instanceUUID }`, INSTANCE_LEAVE `{ instanceUUID }`: for the sending user,
 * - INSTANCE_CLEAR `{ instanceUUID }`: removes every module of the instance,
 * - INSTANCE_LIST `{ instancesList }`: sent by the server on connection and after add / remove.
 * Commands on unknown instances are ignored with a warning.
 */
export default class InstancesRegistry {
	#instances = new Map( ); /// UUID -> Instance
	#users = new Map( ); /// UUID -> InstanceUUID
	#outputFn;
	#instanceOutputFn;

	#commandCallbacks = {
		[ INSTANCE_COMMANDS.INSTANCE_ADD ]: ( data ) => {
			this.addInstance( data?.instanceUUID );
			this.outputInstancesList( );
		},
		[ INSTANCE_COMMANDS.INSTANCE_REMOVE ]: ( data ) => {
			this.removeInstance( data?.instanceUUID );
			this.outputInstancesList( );
		},
		[ INSTANCE_COMMANDS.INSTANCE_JOIN ]: ( data, userUUID ) => {
			this.joinInstance( data?.instanceUUID, userUUID );
		},
		[ INSTANCE_COMMANDS.INSTANCE_LEAVE ]: ( data, userUUID ) => {
			this.leaveInstance( data?.instanceUUID, userUUID );
		},
		[ INSTANCE_COMMANDS.INSTANCE_CLEAR ]: ( data ) => {
			this.clearInstance( data?.instanceUUID );
		},
	}

	/**
	 * @param {( userUUIDs: string[], payload: Object ) => void} outputFn - sends SYSTEM payloads
	 */
	setOutputFn ( outputFn ) {
		this.#outputFn = outputFn;
	}

	/**
	 * @param {( userUUIDs: string[], payload: Object ) => void} instanceOutputFn - sends MODULE payloads of the instances
	 */
	setInstanceOutputFn ( instanceOutputFn ) {
		this.#instanceOutputFn = instanceOutputFn;
	}

	/**
	 * Creates an instance. An existing instance is kept as is.
	 * @param {string} instanceUUID
	 * @returns {Instance|undefined}
	 */
	addInstance ( instanceUUID ) {
		if ( typeof instanceUUID != "string" ) {
			console.warn( `InstancesRegistry - addInstance - invalid instance UUID ${ instanceUUID }` );
			return;
		}

		const existing = this.#instances.get( instanceUUID );
		if ( existing !== undefined ) {
			return existing;
		}

		console.log( `InstancesRegistry - addInstance ${ instanceUUID }` );

		const instance = new Instance( instanceUUID );
		instance.setOutputFn( this.#instanceOutputFn );
		this.#instances.set( instanceUUID, instance );
		return instance;
	}

	/**
	 * Removes an instance, its users leave it first.
	 * @param {string} instanceUUID
	 */
	removeInstance ( instanceUUID ) {
		const instance = this.#instance( instanceUUID, "removeInstance" );
		if ( instance === undefined )
			return;

		console.log( `InstancesRegistry - removeInstance ${ instanceUUID }` );

		for ( const userUUID of instance.users ) {
			this.leaveInstance( instanceUUID, userUUID );
		}
		this.#instances.delete( instanceUUID );
	}

	/**
	 * Adds a user to an instance and sends it the instance state. Leaves its current instance first.
	 * @param {string} instanceUUID
	 * @param {string} userUUID
	 */
	joinInstance ( instanceUUID, userUUID ) {
		const instance = this.#instance( instanceUUID, "joinInstance" );
		if ( instance === undefined )
			return;

		console.log( `InstancesRegistry - joinInstance ${ instanceUUID } ${ userUUID }` );

		const currentUUID = this.#users.get( userUUID );
		if ( currentUUID !== undefined && currentUUID != instanceUUID ) {
			this.leaveInstance( currentUUID, userUUID );
		}

		this.#users.set( userUUID, instanceUUID );
		instance.addUser( userUUID );
	}

	/**
	 * @param {string} instanceUUID
	 * @param {string} userUUID
	 */
	leaveInstance ( instanceUUID, userUUID ) {
		if ( this.#users.get( userUUID ) == instanceUUID ) {
			this.#users.set( userUUID, undefined );
		}

		const instance = this.#instance( instanceUUID, "leaveInstance" );
		if ( instance === undefined )
			return;

		console.log( `InstancesRegistry - leaveInstance ${ instanceUUID } ${ userUUID }` );

		instance.removeUser( userUUID );
	}

	/**
	 * Removes every module of an instance ( synced to its users ).
	 * @param {string} instanceUUID
	 */
	clearInstance ( instanceUUID ) {
		const instance = this.#instance( instanceUUID, "clearInstance" );
		if ( instance === undefined )
			return;

		console.log( `InstancesRegistry - clearInstance ${ instanceUUID }` );

		instance.clearModules( );
	}

	/**
	 * Registers a connected user ( in no instance ) and sends it the instances list.
	 * @param {string} userUUID
	 */
	addUser ( userUUID ) {
		this.#users.set( userUUID, undefined );
		this.outputInstancesList( [ userUUID ] );
	}

	/**
	 * Unregisters a disconnected user, leaving its instance.
	 * @param {string} userUUID
	 */
	removeUser ( userUUID ) {
		const instanceUUID = this.#users.get( userUUID );
		if ( instanceUUID !== undefined ) {
			this.leaveInstance( instanceUUID, userUUID );
		}

		this.#users.delete( userUUID );
	}

	/**
	 * @param {string} instanceUUID
	 * @returns {string[]}
	 */
	instanceUsers ( instanceUUID ) {
		return this.#instances.get( instanceUUID )?.users ?? [ ];
	}

	/**
	 * @param {string} userUUID
	 * @returns {Instance|undefined}
	 */
	userInstance ( userUUID ) {
		const instanceUUID = this.#users.get( userUUID );
		return this.#instances.get( instanceUUID );
	}

	/** @returns {string[]} */
	get instancesList ( ) {
		return [ ...this.#instances.keys( ) ];
	}

	/**
	 * Applies a SYSTEM payload sent by a user.
	 * @param {{ command: string, data: Object }} payload
	 * @param {string} userUUID - sender
	 */
	input ( payload, userUUID ) {
		const { command, data } = payload;

		const callback = this.#commandCallbacks[ command ];
		if ( callback !== undefined ) {
			callback( data, userUUID );
		}
		else {
			console.warn( `InstancesRegistry - has no handler for ${ command }` );
		}
	}

	/**
	 * @param {string} command
	 * @param {Object} data
	 * @param {string[]} [usersUUID] - every connected user if omitted
	 */
	output ( command, data, usersUUID = [ ...this.#users.keys( ) ] ) {
		const payload = { command, data };
		this.#outputFn?.( usersUUID, payload );
	}

	/**
	 * @param {string[]} [usersUUID] - every connected user if omitted
	 */
	outputInstancesList ( usersUUID ) {
		this.output( INSTANCE_COMMANDS.INSTANCE_LIST, { instancesList: this.instancesList }, usersUUID );
	}

	/**
	 * @param {string} instanceUUID
	 * @param {string} caller - for the warning
	 * @returns {Instance|undefined}
	 */
	#instance ( instanceUUID, caller ) {
		const instance = this.#instances.get( instanceUUID );
		if ( instance === undefined ) {
			console.warn( `InstancesRegistry - ${ caller } - unknown instance ${ instanceUUID }` );
		}
		return instance;
	}
}
