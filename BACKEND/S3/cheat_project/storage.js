import { S3Client } from '@aws-sdk/client-s3'

export const BUCKET = 'etna-workshop'

// the keys are not here, the SDK reads AWS_ACCESS_KEY_ID and
// AWS_SECRET_ACCESS_KEY from the environment
export const storage = new S3Client({
    endpoint: 'http://localhost:3900',  // where is Garage, the port of the S3 API
    region: 'garage',                   // our s3_region
    forcePathStyle: true,               // /etna-workshop/hello.txt and not etna-workshop.localhost
})
