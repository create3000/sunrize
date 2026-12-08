"use strict";

const X3D = require ("../../X3D");

class ToolMaterial extends X3D .Material
{
}

Object .defineProperties (ToolMaterial,
{
   ... X3D .X3DNode .getStaticProperties ("ToolMaterial", "Sunrize", 1, "material", "2.0"),
});

module .exports = ToolMaterial;
