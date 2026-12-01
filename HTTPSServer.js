import { join } from "path";
import fs from "fs";
import https from "https";

const SSL_DIR = "/etc/ssl/icos";

/**
 * HTTPS server carrying the secure WebSocket server.
 * @param {{ httpsPort?: number, key?: string, cert?: string }} [config]
 * - httpsPort: default 443
 * - key, cert: file paths, default /etc/ssl/icos/icos.univ-reims.fr.key and /etc/ssl/icos/Cert_bundle.pem
 * @returns {https.Server}
 */
export default function ( config = { } ) {
	const {
		httpsPort = 443,
		key = join( SSL_DIR, "icos.univ-reims.fr.key" ),
		cert = join( SSL_DIR, "Cert_bundle.pem" ),
	} = config;

	//const sslDir = '/etc/ssl/continuum';
	//const keyPath = join(sslDir, 'gscop-continuum.g-scop.grenoble-inp.fr.key');
	//const certPath = join(sslDir, 'Cert_continuum_g-scop_grenoble-inp_fr.pem');

	const options = {
		key: fs.readFileSync( key ),
		cert: fs.readFileSync( cert ),
	};

	const httpsServer = https.createServer( options );
	httpsServer.listen( httpsPort, ( ) => {
		console.log( `HTTPS server running on port ${ httpsPort }` );
	} );
	return httpsServer;
}
