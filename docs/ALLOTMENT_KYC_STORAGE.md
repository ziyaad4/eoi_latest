# Allotment KYC private storage contract

The customer upload route accepts PDF, JPEG and PNG files up to 10 MB. It never writes files into `public/`. Local development stores files under the ignored `private-data/kyc` folder. Production uploads are disabled unless both private storage and malware scanning are configured.

## Required environment

- `KYC_STORAGE_API_URL`: HTTPS endpoint accepting raw document bytes.
- `KYC_STORAGE_API_KEY`: Bearer credential.
- `KYC_STORAGE_DOWNLOAD_API_URL`: HTTPS endpoint that returns a private document by storage key.
- `KYC_FILE_SCAN_API_URL`: HTTPS malware scanning endpoint.
- `KYC_FILE_SCAN_API_KEY`: Bearer credential.

## Upload request

The application POSTs the raw file bytes to `KYC_STORAGE_API_URL` with:

- `Authorization: Bearer <key>`
- `Content-Type: application/pdf | image/jpeg | image/png`
- `x-storage-key: kyc/<random-id>.<extension>`
- `x-checksum-sha256: <sha256>`

The storage provider must store the object privately, encrypt it at rest and return a 2xx response only after durable storage.

## Malware scan request

The application POSTs JSON to `KYC_FILE_SCAN_API_URL`:

```json
{
  "storageKey": "kyc/random-id.pdf",
  "checksumSha256": "sha256",
  "mimeType": "application/pdf",
  "sizeBytes": 123456
}
```

Expected response:

```json
{ "clean": true }
```

Anything other than `clean: true` remains rejected or pending and cannot be manually verified as identity evidence.

## Private document viewing

The application GETs `KYC_STORAGE_DOWNLOAD_API_URL?key=<url-encoded-storage-key>` with the storage Bearer credential. The provider must authorize each request and return the original file bytes. Do not return public object URLs.

## Production requirements

Use a private bucket in the approved company region, encryption at rest, access logging, malware scanning, retention/deletion rules and least-privilege credentials. The company must select and configure a storage and scanning provider before production uploads can be enabled.
