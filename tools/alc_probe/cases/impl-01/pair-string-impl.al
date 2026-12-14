// IMPL-01: a pair whose implementation is a string literal, `Implementation = IFoo = 'FooImpl';`.
// expect: * reject(AL0104,AL0107)
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41 (deferred item 117.1)
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
enum 50105 E implements IFoo
{
    Extensible = true;
    DefaultImplementation = IFoo = FooImpl;
    value(0; A)
    {
        Implementation = IFoo = 'FooImpl';
    }
}
