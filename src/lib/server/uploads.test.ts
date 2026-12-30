/** What a picture may be (→ DECISIONS #397): one of them must not hold up the server. */
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { describe, it } from 'vitest';
import { reencodeUpload, UploadError } from './uploads';

const file = (bytes: Buffer | string, type = 'image/png') =>
	new File([bytes as BlobPart], 'photo', { type });

const canvas = (width: number, height: number) =>
	sharp({ create: { width, height, channels: 3, background: '#5f8d72' } });

async function refusal(photo: File): Promise<string | null> {
	try {
		await reencodeUpload(photo);
		return null;
	} catch (cause) {
		return cause instanceof UploadError ? cause.code : String(cause);
	}
}

describe('reencodeUpload', () => {
	it('reads what phones and recipe pages have', async () => {
		const formats = {
			jpeg: await canvas(1600, 1200).jpeg().toBuffer(),
			png: await canvas(1600, 1200).png().toBuffer(),
			webp: await canvas(1600, 1200).webp().toBuffer(),
			gif: await canvas(1600, 1200).gif().toBuffer(),
			avif: await canvas(1600, 1200).avif({ effort: 0 }).toBuffer()
		};
		for (const [name, bytes] of Object.entries(formats)) {
			const { format, width } = await sharp(await reencodeUpload(file(bytes))).metadata();
			assert.deepEqual([name, format, width], [name, 'webp', 1200]);
		}
	});

	it('refuses a drawing, whatever it calls itself', async () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect/></svg>';
		assert.equal(await refusal(file(svg, 'image/svg+xml')), 'unreadable');
		assert.equal(await refusal(file(svg, 'image/jpeg')), 'unreadable');
	});

	it('refuses more pixels than a phone takes, and takes a 50-megapixel photo', async () => {
		const huge = await canvas(12_000, 12_000).png({ compressionLevel: 1 }).toBuffer();
		assert.equal(await refusal(file(huge)), 'unreadable');
		const phone = await canvas(8160, 6120).jpeg().toBuffer();
		assert.equal(await refusal(file(phone, 'image/jpeg')), null);
	}, 30_000);
});
