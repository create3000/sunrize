"use strict";

const X3D = require ("../../X3D");

class SunrizeToolMaterial extends X3D .Material
{
   getMaterialKey ()
   {
      return "[SunrizeToolMaterial]";
   }

   #undef = new Set ([
      "X3D_CLIP_PLANES",
      "X3D_FOG",
      "X3D_LIGHTING",
      "X3D_SHADOWS",
      "X3D_TEXTURE_PROJECTION",
      "X3D_USE_IBL",
   ]);

   getShaderOptions (geometryContext, renderContext)
   {
      const options = super .getShaderOptions (geometryContext, renderContext)
         .filter (option => !this .#undef .has (option))
         .filter (option => !option .startsWith ("X3D_NUM_LIGHTS"));

      options .push ("X3D_LIGHTING");
      options .push ("X3D_NUM_LIGHTS 1");

      return options;
   }

   setShaderUniforms (gl, shaderObject, textureTransformMapping, textureCoordinateMapping)
   {
      super .setShaderUniforms (gl, shaderObject, textureTransformMapping, textureCoordinateMapping);

      const lightUniforms = shaderObject .x3d_Light [0];

      gl .uniform1i (lightUniforms .type,             1);
      gl .uniform3f (lightUniforms .color,            1, 1, 1);
      gl .uniform1f (lightUniforms .intensity,        1);
      gl .uniform1f (lightUniforms .ambientIntensity, 0);
      gl .uniform3f (lightUniforms .direction,        0, 0, -1);
      gl .uniform1f (lightUniforms .radius,           -1);
   }
}

Object .defineProperties (SunrizeToolMaterial,
{
   ... X3D .X3DNode .getStaticProperties ("SunrizeToolMaterial", "Sunrize", 1, "material", "2.0"),
});

module .exports = SunrizeToolMaterial;
