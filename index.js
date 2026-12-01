import ServerManager from "./ServerManager.js";

/// node ./index.js [port=3000] [https=true] [httpsPort=443] [key=path] [cert=path]
/// values are read as JSON ( numbers, booleans ), plain strings otherwise ( paths )
const config = { };
for ( const arg of process.argv.slice( 2 ) ) {
	const [ argName, argValue ] = arg.split( /=(.*)/ );

	if ( argValue === undefined ) {
		console.warn( `WARNING: poorly formatted argument ${ argName }` );
		continue;
	}

	try {
		config[ argName ] = JSON.parse( argValue );
	} catch ( error ) {
		config[ argName ] = argValue;
	}
}

config.port ??= 3000;
config.https ??= false;

const serverManager = new ServerManager( );
serverManager.start( config );
