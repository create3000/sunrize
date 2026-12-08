"use strict";

const X3D = require ("../../X3D");

class suToolMaterial extends X3D .Material
{
}

Object .defineProperties (suToolMaterial,
{
   ... X3D .X3DNode .getStaticProperties ("suToolMaterial", "Sunrize", 1, "material", "2.0"),
});

module .exports = suToolMaterial;
