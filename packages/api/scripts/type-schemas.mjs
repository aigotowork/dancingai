/** Derive closed JSON wire schemas from canonical TypeScript declarations without a second type model. */
import ts from 'typescript';
export function schemasFromTypes(path, names, id, compilerOptions = {}) {
const program=ts.createProgram([path],{strict:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,...compilerOptions});
const checker=program.getTypeChecker(),source=program.getSourceFile(path),defs={},cache=new Map(); let serial=0;
const diagnostics=ts.getPreEmitDiagnostics(program).filter(item=>item.category===ts.DiagnosticCategory.Error);
if(diagnostics.length)throw new Error(ts.formatDiagnostics(diagnostics,{getCurrentDirectory:()=>process.cwd(),getCanonicalFileName:x=>x,getNewLine:()=> '\n'}));
const ref=name=>({$ref:'#/$defs/'+name});
function schema(type) {
  if(type.flags&ts.TypeFlags.StringLiteral)return {type:'string',const:type.value};
  if(type.flags&ts.TypeFlags.NumberLiteral)return {type:'number',const:type.value};
  if(type.flags&ts.TypeFlags.BooleanLiteral)return {type:'boolean',const:type.intrinsicName==='true'};
  if(type.flags&ts.TypeFlags.String)return {type:'string'};
  if(type.flags&ts.TypeFlags.Number)return {type:'number'};
  if(type.flags&ts.TypeFlags.Null)return {type:'null'};
  if(type.flags&ts.TypeFlags.TemplateLiteral) {
    if(!type.types.every(part=>part.flags&ts.TypeFlags.String))throw new Error('Unsupported template wire type: '+checker.typeToString(type));
    return {type:'string',pattern:'^'+type.texts.map(text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$'};
  }
  // Core nominal strings carry only a compile-time brand object beside the primitive.
  const stringFlags=ts.TypeFlags.String|ts.TypeFlags.StringLiteral|ts.TypeFlags.TemplateLiteral;
  if(type.isIntersection()&&type.types.some(part=>part.flags&stringFlags)&&type.types.every(part=>part.flags&stringFlags||part.flags&ts.TypeFlags.Object&&checker.getPropertiesOfType(part).every(prop=>prop.name==='__brand')))return schema(type.types.find(part=>part.flags&stringFlags));
  if(type.flags&(ts.TypeFlags.Undefined|ts.TypeFlags.Never))return false;
  if(cache.has(type))return ref(cache.get(type));
  if(type.isUnion()){const key='value'+serial++;cache.set(type,key);defs[key]={anyOf:type.types.filter(t=>!(t.flags&ts.TypeFlags.Undefined)).map(schema)};return ref(key);}
  if(checker.isArrayType(type))return {type:'array',items:schema(checker.getTypeArguments(type)[0])};
  if(checker.isTupleType(type)){const items=checker.getTypeArguments(type).map(schema);return {type:'array',items,minItems:items.length,maxItems:items.length};}
  if(cache.has(type))return ref(cache.get(type));
  if(type.flags&ts.TypeFlags.Object||type.isIntersection()) {
    const key='value'+serial++;cache.set(type,key);
    const properties={},required=[];defs[key]={type:'object',properties,required,additionalProperties:false};
    for(const prop of checker.getPropertiesOfType(type)) {
      properties[prop.name]=schema(checker.getTypeOfSymbolAtLocation(prop,prop.valueDeclaration??prop.declarations?.[0]??source));
      if(!(prop.flags&ts.SymbolFlags.Optional))required.push(prop.name);
    }
    const index=checker.getIndexTypeOfType(type,ts.IndexKind.String);if(index)defs[key].additionalProperties=schema(index);
    return ref(key);
  }
  throw new Error('Unsupported wire type: '+checker.typeToString(type));
}
for(const symbol of checker.getExportsOfModule(checker.getSymbolAtLocation(source)))if(names.includes(symbol.name))defs[symbol.name]=schema(checker.getDeclaredTypeOfSymbol(symbol));
return {$id:id,$defs:defs};
}
