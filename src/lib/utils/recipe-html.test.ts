import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { jsonLdScripts, readableMarkup, replaceTags, stripTags } from './recipe-html';

describe('readableMarkup', () => {
	it('leaves out scripts, styles, drawings and comments, whatever is in them', () => {
		const page =
			'<p>a</p><!-- <p>no</p> --><script>if (a < b) "<p>no</p>"</script ><STYLE>p > a {}</STYLE>' +
			'<svg viewBox="0"><path d="M0"/></svg><p>b</p><svg/><p>c</p>';
		assert.equal(readableMarkup(page), '<p>a</p><p>b</p><p>c</p>');
	});

	it('keeps an element whose name only starts like one of those', () => {
		assert.equal(readableMarkup('<styled-box>a</styled-box>'), '<styled-box>a</styled-box>');
	});

	it('keeps the rest of a page whose drawing never ends, and drops it after an open script', () => {
		assert.equal(readableMarkup('<svg><p>a</p>'), '<svg><p>a</p>');
		assert.equal(readableMarkup('<p>a</p><script>let x'), '<p>a</p>');
		assert.equal(readableMarkup('<p>a</p><!-- b'), '<p>a</p>');
	});

	it('ends where the page gets absurd: too deep, too many, too long', () => {
		const deep = readableMarkup('<p>recipe</p>' + '<div>'.repeat(5000));
		assert.ok(deep.startsWith('<p>recipe</p><div>') && deep.length < 1500);
		assert.ok(readableMarkup('<b></b>'.repeat(200_000)).length < 250_000);
		assert.equal(readableMarkup('x'.repeat(3_000_000)).length, 1024 * 1024);
	});

	it('does not take end tags a page left out for depth', () => {
		const list = '<ul>' + '<li>a<p>b'.repeat(5000) + '</ul>';
		assert.equal(readableMarkup(list), list);
	});
});

describe('jsonLdScripts', () => {
	it('finds every card, however its type is written', () => {
		const page =
			'<script type="application/ld+json">1</script>' +
			"<script async type='application/ld+json' id=a>2</script >" +
			'<SCRIPT type=application/ld+json>3</SCRIPT>' +
			'<script type="application/ld+json; charset=utf-8">4</script>' +
			'<script type="text/javascript">no</script>';
		assert.deepEqual([...jsonLdScripts(page)], ['1', '2', '3', '4']);
	});

	it('leaves out one that never ends', () => {
		assert.deepEqual(
			[
				...jsonLdScripts(
					'<script type="application/ld+json">1</script><script type="application/ld+json">2'
				)
			],
			['1']
		);
	});
});

describe('replaceTags', () => {
	it('does what the pattern alone does', () => {
		for (const text of ['a<br>b', 'a < b', 'a < b<i>c</i> > d <', '<<a>>', '', 'x']) {
			assert.equal(stripTags(text), text.replace(/<[^>]*>/g, ' '));
			assert.equal(replaceTags(text, /<br>/g, '\n'), text.replace(/<br>/g, '\n'));
		}
	});
});
