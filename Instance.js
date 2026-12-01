import ModulesRegistry from "./SyncModules/index.js";

/**
 * One shared scene: the server copy of the modules and the users that joined it.
 * Module payloads from users are applied to the server copy, which is sent to users joining later.
 * Importing SyncModules/index.js registers every module type, so the copy keeps each module state.
 */
export default class Instance {
	#UUID;
	#usersUUID = new Set( );
	#outputFn;
	#moduleRegistry;

	/**
	 * @param {string} UUID
	 */
	constructor ( UUID ) {
		this.#UUID = UUID;

		this.#moduleRegistry = new ModulesRegistry( ( payload ) => {
			this.output( this.users, payload );
		} );
	}

	/**
	 * @param {( userUUIDs: string[], payload: Object ) => void} outputFn - sends module payloads to users
	 */
	setOutputFn ( outputFn ) {
		this.#outputFn = outputFn;
	}

	/**
	 * Adds a user and sends it the instance state.
	 * @param {string} userUUID
	 */
	addUser ( userUUID ) {
		this.#usersUUID.add( userUUID );
		this.log( );

		this.outputState( userUUID );
	}

	/** @param {string} userUUID */
	removeUser ( userUUID ) {
		this.#usersUUID.delete( userUUID );
		this.log( );
	}

	/** @returns {string[]} */
	get users ( ) {
		return [ ...this.#usersUUID.keys( ) ];
	}

	log ( ) {
		console.log( `instance ${ this.#UUID } - users: ${ this.users.join( ", " ) || "none" }` );
	}

	/** @returns {string} */
	get UUID ( ) {
		return this.#UUID;
	}

	/**
	 * Applies a module payload to the server copy. Unknown modules are ignored.
	 * @param {{ moduleUUID: string, command: string, data: Object }} payload
	 */
	input ( payload ) {
		const { moduleUUID } = payload;

		const module = this.#moduleRegistry.getModule( moduleUUID );
		module?.input( payload );
	}

	/**
	 * @param {string[]} userUUIDs
	 * @param {Object} payload
	 */
	output ( userUUIDs, payload ) {
		this.#outputFn?.( userUUIDs, payload );
	}

	/**
	 * Sends the registry state, then the state of every module, to one user.
	 * @param {string} userUUID
	 */
	outputState ( userUUID ) {
		const registryState = this.#moduleRegistry.outputState( );
		this.output( [ userUUID ], registryState );

		for ( const module of this.#moduleRegistry.modules.values( ) ) {
			if ( module === this.#moduleRegistry )
				continue;

			this.output( [ userUUID ], module.outputState( ) );
		}
	}

	/**
	 * Removes every module, synced to the users.
	 */
	clearModules ( ) {
		for ( const moduleUUID of [ ...this.#moduleRegistry.modules.keys( ) ] ) {
			if ( moduleUUID == this.#moduleRegistry.UUID )
				continue;

			this.#moduleRegistry.removeModule( moduleUUID, true );
		}
	}
}
