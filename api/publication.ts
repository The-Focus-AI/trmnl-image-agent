import { receivePublication, publicationUnavailable } from '../src/publication.js';

export async function POST(request: Request) {
  try {
    return await receivePublication(request);
  } catch (error) {
    console.error('Dispatch publication unavailable', error instanceof Error ? error.constructor.name : 'StorageError');
    return publicationUnavailable();
  }
}
