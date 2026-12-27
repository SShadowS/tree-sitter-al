// expect: * accept
// source: issue #46: a namespace-qualified and a quoted parent
namespace My.Ns;

interface IBaseA
{
    procedure A(): Integer;
}

interface IBaseB
{
    procedure B(): Integer;
}

#if X
interface ISplit extends My.Ns.IBaseA, "IBaseB"
#else
interface ISplit extends "IBaseB"
#endif
{
    procedure S(): Integer;
}
