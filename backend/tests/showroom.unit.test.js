import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showroomItem } from '../src/services/showroom.service.js';
const image = (type, url, order) => ({ type, url, order });
test('first ordered front only, never primary back/detail or hidden colour', () => {
 const result = showroomItem({ _id:'one', name:'Shirt', slug:'shirt', costPrice:2500, effectivePrice:349000, colours:[
  { isActive:false, images:[image('front','hidden',0)] },
  { isActive:true, hex:'#171717', images:[{ ...image('back','back',0), isPrimary:true },image('front','second',3),image('front','first',1)] },
  { isActive:true, images:[image('front','other-colour',0)] }
 ] });
 assert.deepEqual(result,{ _id:'one', name:'Shirt', slug:'shirt', image:'first', imageAlt:'Shirt', price:349000, colourHex:'#171717' });
});
test('skips products without a visible front image', () => {
 assert.equal(showroomItem({colours:[{isActive:true,images:[image('back','back',0)]}]}),null);
 assert.equal(showroomItem({colours:[{isActive:false,images:[image('front','hidden',0)]}]}),null);
});
