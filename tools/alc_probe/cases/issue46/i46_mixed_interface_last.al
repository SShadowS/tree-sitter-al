// expect: * accept
// source: issue #46: mixed kinds, interface last, shared Access property
#if X
codeunit 50100 CSplit
#else
interface ISplit
#endif
{
    Access = Internal;
}
