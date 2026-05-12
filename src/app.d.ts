declare global {
	const __PUBLIC_API_ORIGIN__: string;
	const __PUBLIC_LEGACY_SEARCH_PAGE_ORIGIN__: string;
	const __PUBLIC_DATA_ORIGIN__: string;

	interface Window {
		vis?: unknown;
		__lcPrimedCompressedPayloads?: Record<string, Promise<ArrayBuffer>>;
		[key: string]: unknown;
	}

	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}



export { };
