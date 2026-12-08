"use strict";

const X3D = require ("../../X3D");

class SunrizeToolMaterial extends X3D .Material
{
}

Object .defineProperties (SunrizeToolMaterial,
{
   ... X3D .X3DNode .getStaticProperties ("SunrizeToolMaterial", "Sunrize", 1, "material", "2.0"),
});

module .exports = SunrizeToolMaterial;
