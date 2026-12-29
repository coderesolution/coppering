<?php
/**
 * Plugin Name: Coppering
 * Description: Emails you when a page of this site runs on someone else's domain, asks AI training bots and copying tools to stay away, and says in the code who owns the site.
 * Version: 0.2.0
 * Requires at least: 6.4
 * Requires PHP: 7.4
 * License: MIT
 * Update URI: https://github.com/coderesolution/coppering
 * Text Domain: coppering
 */

namespace Coppering;

defined( 'ABSPATH' ) || exit;

const OPTION     = 'coppering_settings';
const LOG        = 'coppering_copies';
const ROUTE      = 'coppering/v1';
const DAILY      = 10;
const REMIND     = 30 * DAY_IN_SECONDS;
const MIRRORS    = array( 'translate.goog', 'web.archive.org', 'archive.ph', 'archive.today', 'archive.is', 'cc.bingj.com' );
const TRAINING   = array( 'Amazonbot', 'Bytespider', 'CCBot', 'ClaudeBot', 'GPTBot', 'meta-externalagent', 'Applebot-Extended' );
const COPIERS    = array( 'HTTrack', 'Wget' );

function settings(): array {
	return wp_parse_args(
		(array) get_option( OPTION, array() ),
		array(
			'email'   => get_option( 'admin_email' ),
			'owner'   => get_bloginfo( 'name' ),
			'terms'   => '',
			'domains' => '',
		)
	);
}

function bare_host( string $host ): string {
	return rtrim( preg_replace( '/^www\./', '', strtolower( $host ) ), '.' );
}

function is_within( string $host, array $parents ): bool {
	foreach ( $parents as $parent ) {
		if ( $host === $parent || substr( $host, -strlen( ".$parent" ) ) === ".$parent" ) {
			return true;
		}
	}
	return false;
}

/** This site's own domain first, then any others it answers on. */
function own_hosts(): array {
	$others = preg_split( '/[\s,]+/', settings()['domains'], -1, PREG_SPLIT_NO_EMPTY );
	return array_values( array_unique( array_map( __NAMESPACE__ . '\bare_host', array_merge( array( (string) wp_parse_url( home_url(), PHP_URL_HOST ) ), $others ) ) ) );
}

/**
 * Inline, because a copied page keeps its inline scripts while its other files stop loading. Base64, because copying
 * tools, and anyone who finds and replaces your name, rewrite any address they can read.
 */
function alarm_script(): string {
	$url  = rest_url( ROUTE . '/seen' );
	$join = false === strpos( $url, '?' ) ? '?' : '&';
	$mark = base64_encode( implode( ',', own_hosts() ) . ' ' . $url ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions
	return '(()=>{const[o,u]=atob("' . $mark . '").split(" "),l=location,h=l.hostname.replace(/^www\./,"");if(h&&!o.split(",").some(d=>h===d||h.endsWith("."+d)))fetch(u+"' . $join . 'of="+o.split(",")[0]+"&from="+encodeURIComponent(l.origin+l.pathname)).catch(()=>{})})()';
}

function notice_lines(): array {
	$settings = settings();
	$lines    = array(
		"Copyright {$settings['owner']}. All rights reserved.",
		'The design, code and images of this site are not licensed for copying, scraping, rebuilding, resale or use as a template, by hand or with an AI tool.',
	);
	if ( $settings['terms'] ) {
		$lines[] = "Terms: {$settings['terms']}";
	}
	return $lines;
}

add_action(
	'wp_head',
	function () {
		$settings = settings();
		$lines    = notice_lines();
		echo "\n<!--\n" . esc_html( str_replace( '--', '- -', implode( "\n", $lines ) ) ) . "\n-->\n";
		echo '<meta name="copyright" content="' . esc_attr( $lines[0] ) . '">' . "\n";
		if ( $settings['terms'] ) {
			echo '<link rel="license" href="' . esc_url( $settings['terms'] ) . '">' . "\n";
		}
		// Asks optimisation plugins and Cloudflare's Rocket Loader to leave it where it is.
		wp_print_inline_script_tag(
			alarm_script(),
			array(
				'data-cfasync'     => 'false',
				'data-no-optimize' => '1',
				'data-no-defer'    => '1',
			)
		);
	},
	1
);

add_filter(
	'robots_txt',
	function ( $output, $is_public ) {
		if ( ! $is_public ) {
			return $output;
		}
		$group = fn( array $bots ) => implode( "\n", array_map( fn( $bot ) => "User-agent: $bot", $bots ) ) . "\nDisallow: /\n";
		return implode( "\n", array_map( fn( $line ) => "# $line", notice_lines() ) ) . "\n\n" . rtrim( $output )
			. "\n\n# AI training is not welcome. Search and AI answers that link back are.\n" . $group( TRAINING )
			. "\n" . $group( array( '__usage_ai-training' ) )
			. "\n# Programs that save a whole site.\n" . $group( COPIERS );
	},
	99,
	2
);

/** The copy's host and page, or null for anything but another public site's own page. */
function read_report( string $from, string $origin, string $of ): ?array {
	$page = wp_parse_url( $from );
	$own  = own_hosts();

	if ( strlen( $from ) > 2048 || empty( $page['host'] ) || ! in_array( $page['scheme'] ?? '', array( 'http', 'https' ), true ) || $of !== $own[0] ) {
		return null;
	}

	$page_origin = strtolower( $page['scheme'] . '://' . $page['host'] ) . ( isset( $page['port'] ) ? ':' . $page['port'] : '' );
	$host        = bare_host( $page['host'] );
	$is_address  = filter_var( trim( $host, '[]' ), FILTER_VALIDATE_IP );
	$is_public   = $is_address
		? (bool) filter_var( $host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE )
		: (bool) preg_match( '/^[a-z0-9.-]+\.[a-z0-9-]+$/', $host ) && ! preg_match( '/(?:^|\.)(?:localhost|local|test|internal)$/', $host );

	/** Hosts that may show this site, such as a staging host at your provider. */
	$ignored = (array) apply_filters( 'coppering_ignore_hosts', array() );

	if ( $page_origin !== $origin || ! $is_public || is_within( $host, array_merge( $own, MIRRORS, $ignored ) ) ) {
		return null;
	}

	return array(
		'host' => $host,
		'page' => $page_origin . ( $page['path'] ?? '/' ),
	);
}

/** One email a copy, then a reminder a month while it is up, and ten new copies a day at most. */
function raise_alarm( array $report ): void {
	$log    = (array) get_option( LOG, array() );
	$now    = time();
	$recent = array_filter( $log, fn( $entry ) => $entry['tried'] > $now - DAY_IN_SECONDS );
	$last   = $log[ $report['host'] ]['told'] ?? 0;

	if ( $last > $now - REMIND || ( count( $recent ) >= DAILY && ! isset( $recent[ $report['host'] ] ) ) ) {
		return;
	}

	$site = own_hosts()[0];
	$sent = wp_mail(
		settings()['email'],
		"Possible copy of $site: {$report['host']}",
		"Page: {$report['page']}\n\nCode from $site ran in a browser on this address, which isn't one of yours.\n\n"
		. "Check first: reports can be faked, so look at the page with care before you act on it.\n"
		. "If it's real: save dated screenshots and the page source before you contact anyone.\n"
	);

	$log[ $report['host'] ] = array(
		'page'  => $report['page'],
		'first' => $log[ $report['host'] ]['first'] ?? $now,
		'tried' => $now,
		// An email that failed doesn't count, so the next visit to the copy has another go.
		'told'  => $sent ? $now : 0,
	);
	update_option( LOG, array_slice( $log, -200, null, true ), false );
}

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			ROUTE,
			'/seen',
			array(
				'methods'             => 'GET',
				// Public by nature: the caller is the copy.
				'permission_callback' => '__return_true',
				'callback'            => function ( \WP_REST_Request $request ) {
					$report = read_report( (string) $request['from'], (string) $request->get_header( 'origin' ), (string) $request['of'] );
					if ( $report ) {
						raise_alarm( $report );
					}
					$response = new \WP_REST_Response( null, 204 );
					$response->header( 'Cache-Control', 'no-store' );
					return $response;
				},
			)
		);
	}
);

add_action(
	'admin_init',
	function () {
		register_setting(
			OPTION,
			OPTION,
			array(
				'sanitize_callback' => fn( $input ) => array(
					'email'   => sanitize_email( $input['email'] ?? '' ),
					'owner'   => sanitize_text_field( $input['owner'] ?? '' ),
					'terms'   => esc_url_raw( $input['terms'] ?? '' ),
					'domains' => sanitize_text_field( $input['domains'] ?? '' ),
				),
			)
		);
	}
);

add_action( 'admin_menu', fn() => add_options_page( 'Coppering', 'Coppering', 'manage_options', OPTION, __NAMESPACE__ . '\settings_page' ) );

function settings_page(): void {
	$settings = settings();
	$fields   = array(
		'email'   => array( 'Email alarms to', 'email', '' ),
		'owner'   => array( 'Owner of the site', 'text', 'The legal name for the copyright notice.' ),
		'terms'   => array( 'Terms page', 'url', 'Optional. The page that says what may be done with your content.' ),
		'domains' => array( 'Other domains of yours', 'text', 'Optional. Any other domain that shows this site, separated by commas. Subdomains already count.' ),
	);
	$log      = array_reverse( (array) get_option( LOG, array() ), true );
	?>
	<div class="wrap">
		<h1>Coppering</h1>
		<form method="post" action="options.php">
			<?php settings_fields( OPTION ); ?>
			<table class="form-table" role="presentation">
				<?php foreach ( $fields as $name => list( $label, $type, $help ) ) : ?>
					<tr>
						<th scope="row"><label for="coppering-<?php echo esc_attr( $name ); ?>"><?php echo esc_html( $label ); ?></label></th>
						<td>
							<input class="regular-text" id="coppering-<?php echo esc_attr( $name ); ?>" type="<?php echo esc_attr( $type ); ?>" name="<?php echo esc_attr( OPTION . "[$name]" ); ?>" value="<?php echo esc_attr( $settings[ $name ] ); ?>" <?php echo $help ? 'aria-describedby="coppering-' . esc_attr( $name ) . '-help"' : ''; ?>>
							<?php if ( $help ) : ?>
								<p class="description" id="coppering-<?php echo esc_attr( $name ); ?>-help"><?php echo esc_html( $help ); ?></p>
							<?php endif; ?>
						</td>
					</tr>
				<?php endforeach; ?>
			</table>
			<?php submit_button(); ?>
		</form>
		<?php if ( file_exists( ABSPATH . 'robots.txt' ) ) : ?>
			<div class="notice notice-warning inline"><p>There is a robots.txt file in the site's folder, so WordPress isn't writing it and the bot rules aren't in it. Add them to that file by hand.</p></div>
		<?php endif; ?>
		<h2>Possible copies</h2>
		<?php if ( ! $log ) : ?>
			<p>None reported.</p>
		<?php else : ?>
			<p>Reports can be faked. Look before you act, and save evidence before you contact anyone.</p>
			<table class="widefat striped">
				<thead><tr><th scope="col">Page</th><th scope="col">First seen</th><th scope="col">Email</th></tr></thead>
				<tbody>
					<?php foreach ( $log as $entry ) : ?>
						<tr>
							<td><?php echo esc_html( $entry['page'] ); ?></td>
							<td><?php echo esc_html( wp_date( 'j F Y, H:i', $entry['first'] ) ); ?></td>
							<td><?php echo $entry['told'] ? 'Sent' : 'Failed: check that this site can send email'; ?></td>
						</tr>
					<?php endforeach; ?>
				</tbody>
			</table>
		<?php endif; ?>
	</div>
	<?php
}

register_uninstall_hook( __FILE__, __NAMESPACE__ . '\uninstall' );

function uninstall(): void {
	delete_option( OPTION );
	delete_option( LOG );
}
