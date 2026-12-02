import * as Minio from 'minio'

export const BUCKET = 'workshop'

export const storage = new Minio.Client({
    endPoint: 'localhost',          // where is MinIO
    port: 9000,                     // the port of the API
    useSSL: false,                  // http and not https
    accessKey: 'etna-admin',        // our MINIO_ROOT_USER
    secretKey: 'etna-password',     // our MINIO_ROOT_PASSWORD
})

if (!await storage.bucketExists(BUCKET)) {
    await storage.makeBucket(BUCKET)
    console.log('bucket', BUCKET, 'created')
}
