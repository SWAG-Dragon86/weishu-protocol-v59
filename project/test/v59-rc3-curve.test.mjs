import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchorAdjustment, bondAnchorAdjustment, validateAnchor } from '../rc3/curve.mjs';

test('RC3 preserves the 200-layer value and tapers the post-300 slope continuously',()=>{
  const bond={slope:0.002,rc3:{anchorDelta:.35,longSlope:.0016}};
  validateAnchor(bond);
  assert.equal(anchorAdjustment(bond,199,bond.slope),0);
  assert.equal(anchorAdjustment(bond,200,bond.slope),0);
  assert.equal(anchorAdjustment(bond,250,bond.slope),.175);
  assert.equal(anchorAdjustment(bond,300,bond.slope),.35);
  const value=L=>bond.slope*(L-200)+anchorAdjustment(bond,L,bond.slope);
  assert.ok(Math.abs(value(301)-value(300)-.0016)<1e-10);
  assert.ok(value(10000)>value(300));
});
test('A covenant attack-type anchor never leaks into the independent attack speed field',()=>{
  const bond={slope:8,attackSpeedSlope:.15,rc3:{anchorDelta:600}};
  assert.equal(bondAnchorAdjustment(bond,300,bond.slope,'slope'),600);
  assert.equal(bondAnchorAdjustment(bond,300,bond.attackSpeedSlope,'attackSpeedSlope'),0);
  assert.equal(bondAnchorAdjustment(bond,10000,bond.attackSpeedSlope,'attackSpeedSlope'),0);
});
test('RC3 rejects decreasing segments and derivative edits to a nonlinear historical tail',()=>{
  assert.throws(()=>validateAnchor({slope:1,rc3:{anchorDelta:-110}}),RangeError);
  assert.throws(()=>validateAnchor({perLayer:.1,tail:{},rc3:{longSlope:.2}}),RangeError);
});
